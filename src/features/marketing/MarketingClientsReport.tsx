import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Download, FileText, Info, Search, X } from "lucide-react";
import type { SalesChannel } from "./marketing-sales-map-data";
import { demoReport, DEMO_CLIENTS } from "./marketing-demo-data";

type RecordRow = { contratoId:string;cliente:string;municipio:string;uf:string;fechadoEm:string;modalidade:"online"|"presencial" };
type ReportResponse = { source:"sra_luck_operacional"|"demonstracao_sintetica";ano:number;status:"aguardando_integracao"|"pronto";registros:RecordRow[];atualizadoEm:string|null };
function valid(r:unknown,year:number):r is ReportResponse{
 if(!r||typeof r!=="object")return false;
 const v=r as Partial<ReportResponse>;
 return (v.source==="sra_luck_operacional"||v.source==="demonstracao_sintetica")&&v.ano===year&&(v.status==="pronto"||v.status==="aguardando_integracao")&&Array.isArray(v.registros)&&v.registros.length<=50000&&
 (v.status!=="aguardando_integracao"||v.registros.length===0)&&
 v.registros.every(x=>typeof x.contratoId==="string"&&typeof x.cliente==="string"&&typeof x.municipio==="string"&&typeof x.uf==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.fechadoEm)&&
 Number(x.fechadoEm.slice(0,4))===year&&(x.modalidade==="online"||x.modalidade==="presencial"));
}
function csvCell(t:string){return '"'+t.replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';}
export function MarketingClientsReport({ano,canal,uf,origem="",onClose,demo=false}:{ano:number;canal:SalesChannel;uf:string|null;origem?:string;onClose:()=>void;demo?:boolean}){
 const reduce=useReducedMotion();
 const [report,setReport]=useState<ReportResponse|null>(null),[status,setStatus]=useState<"loading"|"done"|"error">("loading"),[error,setError]=useState("");
 const [search,setSearch]=useState("");
 useEffect(()=>{
  const ctrl=new AbortController();setStatus("loading");setReport(null);setError("");
  if(demo){setReport(demoReport(ano));setStatus("done");return()=>ctrl.abort();}
  fetch("/api/admin/marketing/vendas-relatorio?ano="+ano,{credentials:"same-origin",cache:"no-store",signal:ctrl.signal})
  .then(async r=>{const x:unknown=await r.json();if(!r.ok)throw new Error("Não foi possível acessar o relatório autorizado.");if(!valid(x,ano))throw new Error("O relatório retornou formato inválido.");return x;})
  .then(r=>{if(!ctrl.signal.aborted){setReport(r);setStatus("done");}})
  .catch(e=>{if(!ctrl.signal.aborted&&e.name!=="AbortError"){setError(e instanceof Error?e.message:"Falha na consulta");setStatus("error");}});
  return()=>ctrl.abort();
 },[ano,demo]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key);},[onClose]);
 const originIds=useMemo(()=>demo&&origem?new Set(DEMO_CLIENTS.filter(c=>c.origem===origem).map(c=>c.id)):null,[demo,origem]);
 const rows=useMemo(()=>report?.registros.filter(x=>(!originIds||originIds.has(x.contratoId))&&(!uf||x.uf===uf)&&(canal==="ambos"||x.modalidade===canal)&&
 [x.cliente,x.municipio,x.contratoId].some(v=>v.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")))).sort((a,b)=>b.fechadoEm.localeCompare(a.fechadoEm))??[],[report,uf,canal,search,originIds]);
 function exportCsv(){
  if(!report||report.status!=="pronto"||rows.length===0)return;
  const records=[["Origem","Contrato","Cliente","Cidade","UF","Fechamento","Modalidade"].join(";"),...rows.map(r=>[demo?"FICTÍCIO / DEMONSTRAÇÃO":"OPERACIONAL",r.contratoId,r.cliente,r.municipio,r.uf,r.fechadoEm,r.modalidade].map(csvCell).join(";"))];
  const file=new Blob(["\ufeff"+records.join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(file);const a=document.createElement("a");a.href=url;a.download=`${demo?"DEMO-FICTICIO-":""}sra-luck-contratos-${ano}-${canal}-${uf??"brasil"}.csv`;a.click();URL.revokeObjectURL(url);
 }
 return <motion.div className="mk-geo-modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <motion.section role="dialog" aria-modal="true" aria-labelledby="mk-geo-report-title" className="mk-geo-modal mk-geo-report-modal" initial={reduce?false:{y:28,scale:.96,opacity:0}} animate={{y:0,scale:1,opacity:1}} exit={{y:14,opacity:0}} transition={{duration:.26}}>
   <button type="button" aria-label="Fechar relatório" className="mk-geo-modal-close" onClick={onClose}><X size={17}/></button>
   <span className="mk-geo-caption">{demo?"RELATÓRIO FICTÍCIO · DEMONSTRAÇÃO":"DOCUMENTAÇÃO COMERCIAL"} · {ano}</span>
   <h2 id="mk-geo-report-title"><FileText size={23}/> Relatório de clientes</h2>
   <p>Contratos {demo?"fictícios com data simulada de fechamento em":"fechados em"} {ano}, {uf?`estado ${uf}`:"Brasil"}, modalidade {canal}. A lista respeita os filtros do mapa{origem?`, incluindo a origem ${origem}`:""}. {demo?"Dados simulados, não existem no CRM nem no Supabase.":""}</p>
   <div className="mk-geo-report-controls"><label className="mk-state-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} type="search" placeholder="Pesquisar cliente, cidade ou contrato" aria-label="Pesquisar no relatório"/></label><button type="button" disabled={report?.status!=="pronto"||rows.length===0} onClick={exportCsv}><Download size={14}/> Exportar CSV</button></div>
   <div className="mk-geo-report-content">
    {status==="loading"?<p role="status">Consultando registros autorizados…</p>:status==="error"?<p role="alert">{error}</p>:report?.status!=="pronto"?<div className="mk-geo-modal-info"><Info size={19}/><span>A integração do CRM para contratos por ano, cidade e modalidade ainda não está pronta. Os relatórios e exportações serão liberados após validar a origem dos dados; nenhum cadastro fictício é exibido.</span></div>:rows.length? <div className="mk-geo-report-table-wrap"><table><thead><tr><th>Cliente</th><th>Cidade</th><th>Fechamento</th><th>Tipo</th></tr></thead><tbody>{rows.map(r=><tr key={r.contratoId}><td>{r.cliente}<small>{r.contratoId}</small></td><td>{r.municipio}/{r.uf}</td><td>{r.fechadoEm.split("-").reverse().join("/")}</td><td>{r.modalidade}</td></tr>)}</tbody></table></div>:<p role="status">Não há contratos correspondentes aos filtros.</p>}
   </div>
   <div className="mk-geo-report-foot"><span>{demo?"SOMENTE DEMONSTRAÇÃO · ":""}{report?.status==="pronto"?`${rows.length.toLocaleString("pt-BR")} contratos na seleção`:"Dados ainda não integrados"}</span><button type="button" onClick={onClose}>Voltar ao mapa</button></div>
  </motion.section>
 </motion.div>;
}
