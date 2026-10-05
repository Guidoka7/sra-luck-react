import { useEffect,useState } from 'react';
import { EMPTY_FILTERS,type BiRecord,type BiRecordsResponse,type RecordEntity } from './report-contract';
export function BiFilterSelect({entity,label,value,onChange}:{entity:RecordEntity;label:string;value:string;onChange:(value:string)=>void}) {
 const [records,setRecords]=useState<BiRecord[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  (async()=>{
   const rows:BiRecord[]=[];let cursor:string|null=null;const seen=new Set<string>();setLoading(true);setError('');
   do {const query=new URLSearchParams({entity,...EMPTY_FILTERS});if(cursor)query.set('cursor',cursor);const response=await fetch(`/api/admin/bi/records?${query}`,{cache:'no-store',signal:controller.signal});const result=await response.json() as BiRecordsResponse & {erro?:string};if(!response.ok)throw new Error(result.erro||'Catálogo indisponível.');if(!Array.isArray(result.records))throw new Error('Catálogo indisponível.');rows.push(...result.records);cursor=result.nextCursor;if(cursor){if(seen.has(cursor))throw new Error('A leitura do catálogo não avançou.');seen.add(cursor);}}while(cursor&&!controller.signal.aborted);
   if(!controller.signal.aborted)setRecords(rows);
  })().catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Catálogo indisponível.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[entity]);
 return <label>{label}<select value={value} disabled={loading||!records.length} onChange={e=>onChange(e.target.value)}><option value="">{loading?'Carregando catálogo…':records.length?'Todos':'Aguardando catálogo'}</option>{value&&!records.some(row=>row.id===value)&&<option value={value}>Seleção salva</option>}{[...records].sort((a,b)=>String(a.data.name||a.id).localeCompare(String(b.data.name||b.id),'pt-BR')).map(row=><option key={row.id} value={row.id}>{String(row.data.name||row.data.label||row.id)}</option>)}</select>{error&&<span role="alert">{error}</span>}</label>;
}
