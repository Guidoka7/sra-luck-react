import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Info, RefreshCw, X } from 'lucide-react';
import { ENTITY_LABELS, RECORD_ENTITIES, recordsCsv, type BiRecord, type BiRecordsResponse, type reportLocation } from './report-contract';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';
import { BiDialog } from './BiDialog';

type Location=ReturnType<typeof reportLocation>;
async function readPage(location:Location,cursor:string|null,signal:AbortSignal) {
 const query=new URLSearchParams({entity:location.entity,...location.filters});if(cursor)query.set('cursor',cursor);
 const response=await fetch(`/api/admin/bi/records?${query}`,{cache:'no-store',signal});const data=await response.json();
 if(!response.ok)throw new Error(data.erro||'Não foi possível consultar os registros.');
 if(!Array.isArray(data.records)||typeof data.sourceConfigured!=='boolean')throw new Error('A versão da consulta de registros não está disponível.');
 return data as BiRecordsResponse;
}
export function BiRecordsPanel({location,revision,onNavigate}:{location:Location;revision:number;onNavigate:(location:Location)=>void}) {
 const [cursor,setCursor]=useState<string|null>(null); const [previous,setPrevious]=useState<(string|null)[]>([]);
 const [data,setData]=useState<BiRecordsResponse|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
 const [sort,setSort]=useState({key:'id',direction:1});const [selected,setSelected]=useState<BiRecord|null>(null);
 const [exporting,setExporting]=useState(false);const exportAbort=useRef<AbortController|null>(null);
 const queryKey=JSON.stringify([location.entity,location.filters]);
 useEffect(()=>{setCursor(null);setPrevious([]);setSelected(null);exportAbort.current?.abort();setExporting(false);},[queryKey,revision]);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');setData(null);
  readPage(location,cursor,controller.signal).then(value=>{if(!controller.signal.aborted)setData(value);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Erro ao carregar registros.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[queryKey,cursor,revision,retry]);
 useEffect(()=>()=>exportAbort.current?.abort(),[]);
 async function exportAll() {
  const controller=new AbortController();exportAbort.current?.abort();exportAbort.current=controller;setExporting(true);setError('');
  try {
   const rows:BiRecord[]=[];let next:string|null=null;const seen=new Set<string>();
   do {const result=await readPage(location,next,controller.signal);if(!result.sourceConfigured)throw new Error('A fonte do BI ainda não está configurada.');rows.push(...result.records);next=result.nextCursor;if(next){if(seen.has(next))throw new Error('A paginação não avançou. A exportação foi interrompida.');seen.add(next);}} while(next&&!controller.signal.aborted);
   if(controller.signal.aborted)return;
   if(!rows.length)throw new Error('Não há registros para exportar com estes filtros.');
   const blob=new Blob([recordsCsv(rows)],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`sra-luck-bi-${location.entity}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch(e) {if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Não foi possível exportar.');}
  finally {if(exportAbort.current===controller){exportAbort.current=null;setExporting(false);}}
 }
 const fields=[...new Set((data?.records??[]).flatMap(row=>Object.keys(row.data)))].filter(key=>key!=='id'&&key!=='custom_fields').sort();
 const value=(row:BiRecord,key:string)=>key==='id'?row.id:row.data[key];
 const show=(v:unknown)=>v==null?'—':typeof v==='object'?JSON.stringify(v):String(v);
 const rows=[...(data?.records??[])].sort((a,b)=>show(value(a,sort.key)).localeCompare(show(value(b,sort.key)),'pt-BR',{numeric:true})*sort.direction);
 return <section className={styles.panel}><header className={styles.panelHeading}><div><h3>Registros recebidos do CRM</h3><p>Dados da integração BI, independentes do cadastro no aplicativo.</p></div><button type="button" disabled={loading||exporting||!data?.sourceConfigured} onClick={exportAll}><Download size={16}/>{exporting?'Exportando…':'Exportar resultado completo'}</button></header>
  <div className={extra.recordToolbar}><label>Consultar<select value={location.entity} onChange={e=>onNavigate({...location,entity:e.target.value as Location['entity']})}>{RECORD_ENTITIES.map(entity=><option key={entity} value={entity}>{ENTITY_LABELS[entity]}</option>)}</select></label><span>Ordenação na página atual · até 100 registros por página</span>{exporting&&<button type="button" onClick={()=>exportAbort.current?.abort()}>Cancelar exportação</button>}</div>
  {error&&<div className={extra.errorNotice} role="alert"><Info size={17}/><span>{error}</span><button type="button" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></div>}
  {loading?<div className={styles.state} role="status"><RefreshCw size={22} className={styles.spin}/><p>Consultando registros…</p></div>:data&&!data.sourceConfigured?<div className={styles.state}><Info size={25}/><h3>A fonte do BI ainda não está configurada</h3><p>Conecte e carregue os dados pelo Console de integrações para consultar os registros.</p></div>:data&&<>
   <div className={`${styles.tableScroll} ${extra.recordsTable}`} tabIndex={0} role="region" aria-label="Registros recebidos, com rolagem horizontal"><table><thead><tr>{['id',...fields].map(key=><th scope="col" key={key} aria-sort={sort.key===key?sort.direction===1?'ascending':'descending':'none'}><button type="button" onClick={()=>setSort(old=>({key,direction:old.key===key?-old.direction:1}))}>{key==='id'?'ID RD':key}{sort.key===key?(sort.direction===1?' ↑':' ↓'):''}</button></th>)}<th scope="col">Detalhes</th></tr></thead><tbody>{rows.length?rows.map(row=><tr key={row.id}>{['id',...fields].map(key=><td key={key}>{show(value(row,key))}</td>)}<td><button type="button" onClick={()=>setSelected(row)}>Abrir registro</button></td></tr>):<tr><td colSpan={fields.length+2}><strong>{data.nextCursor?'Continue a leitura para procurar registros correspondentes.':'Nenhum registro encontrado.'}</strong><span>{data.nextCursor?'Os filtros são aplicados à leitura completa da fonte.':'Não há registros recebidos correspondentes a esta consulta.'}</span></td></tr>}</tbody></table></div>
   <div className={extra.pagination}><button type="button" disabled={!previous.length} onClick={()=>{setCursor(previous[previous.length-1]);setPrevious(old=>old.slice(0,-1));}}><ArrowLeft size={15}/>Anterior</button><span>Página {previous.length+1} · {rows.length} registros</span><button type="button" disabled={!data.nextCursor} onClick={()=>{setPrevious(old=>[...old,cursor]);setCursor(data.nextCursor);}}>Próxima<ArrowRight size={15}/></button></div>
   <p className={extra.smallNote}>Estado atual do CRM. Esta consulta não reconstrói eventos históricos ausentes nem substitui os indicadores homologados do PBIX.</p>
  </>}
  {selected&&<BiDialog label="Detalhes do registro" onClose={()=>setSelected(null)}><button type="button" className={extra.closeModal} aria-label="Fechar registro" onClick={()=>setSelected(null)}><X size={20}/></button><h2 id="bi-record-title">{String(selected.data.name||selected.data.subject||selected.id)}</h2><p>ID RD: {selected.id}</p><dl className={extra.recordDetails}>{Object.entries(selected.data).map(([key,val])=><div key={key}><dt>{key}</dt><dd>{show(val)}</dd></div>)}</dl></BiDialog>}
 </section>;
}
