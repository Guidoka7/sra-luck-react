import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, CalendarRange, ChevronLeft, ChevronRight, Info, Search, ShieldCheck, TrendingDown, Users, X } from "lucide-react";
import type { CancellationCohort, CancellationSummary } from "../../../worker/marketing-cancellation";
import "./marketing-cancellations.css";

const SHORT=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const percent=(v:number|null)=>v===null?"—":v.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";
const dateBR=(v:string)=>v.slice(8,10)+"/"+v.slice(5,7)+"/"+v.slice(0,4);
type Scope="ano"|"mes";
type Filter="todos"|"ativo"|"cancelado";
function RatioRing({cohort,size="medium"}:{cohort:CancellationCohort;size?:"small"|"medium"|"large"}){
 const reduce=useReducedMotion();
 const circumference=2*Math.PI*46;
 const ratio=cohort.taxa===null?0:cohort.cancelados/cohort.total;
 return <div className={"mk-cancel-ring mk-cancel-ring-"+size}>
  <svg viewBox="0 0 120 120" role="img" aria-label={cohort.total?cohort.ativos+" ativos, "+cohort.cancelados+" cancelados, "+percent(cohort.taxa)+" de cancelados":"Sem contratos na seleção"}>
   <circle cx="60" cy="60" r="46" strokeWidth="10" stroke="#dcf5eb" fill="none"/>
   {cohort.total>0&&<motion.circle cx="60" cy="60" r="46" fill="none" stroke="#e35a69" strokeWidth="10" strokeLinecap="round"
    transform="rotate(-90 60 60)" strokeDashoffset="0"
    initial={reduce?false:{strokeDasharray:"0 "+circumference}}
    animate={{strokeDasharray:circumference*ratio+" "+circumference}}
    transition={{duration:1.05,ease:[.22,.7,.16,1]}}/>}
  </svg>
  <span className="mk-cancel-ring-center"><strong>{percent(cohort.taxa)}</strong><small>{cohort.total?"cancelados":"sem base"}</small></span>
 </div>;
}
export function CancellationCompact({cohort,period,onOpen}:{cohort:CancellationCohort;period:string;onOpen:()=>void}){
 const reduce=useReducedMotion();
 return <motion.button type="button" className="mk-cancel-compact" onClick={onOpen}
  whileHover={reduce?undefined:{y:-2}} whileTap={reduce?undefined:{scale:.993}}
  aria-label={"Abrir análise de ativos e cancelados de "+period}>
   <span className="mk-cancel-compact-label"><span className="mk-cancel-icon"><TrendingDown size={16}/></span><span><b>Ativos × cancelamentos</b><small>Clientes cadastrados em {period} · status de hoje</small></span></span>
   <RatioRing cohort={cohort} size="small"/>
   <span className="mk-cancel-compact-nums"><b><i className="mk-cancel-dot is-active"/>{cohort.ativos} ativos</b><b><i className="mk-cancel-dot is-cancelled"/>{cohort.cancelados} cancelados</b></span>
   <span className="mk-cancel-compact-cta">Analisar <ChevronRight size={16}/></span>
  </motion.button>;
}
export function CancellationExpanded({data,initialScope,initialIndex,onClose}:{data:CancellationSummary;initialScope:Scope;initialIndex:number;onClose:()=>void}){
 const reduce=useReducedMotion();
 const [scope,setScope]=useState<Scope>(initialScope);
 const [index,setIndex]=useState(initialIndex);
 const [filter,setFilter]=useState<Filter>("todos");
 const [term,setTerm]=useState("");
 const current=data.meses[index];
 const scopeData=scope==="ano"?data.ano:current;
 const search=term.toLocaleLowerCase("pt-BR");
 const people=useMemo(()=>scopeData.pessoas.filter(p=>(filter==="todos"||p.status===filter)&&p.nome.toLocaleLowerCase("pt-BR").includes(search)),[scopeData,filter,search]);
 const year=Number(data.ano.referencia);
 const changeScope=(newScope:Scope)=>{setScope(newScope);setFilter("todos");setTerm("");};
 const monthName=SHORT[index]+"/"+year;
 useEffect(()=>{
  const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};
  document.addEventListener("keydown",esc);
  const releaseScroll = lockBodyScroll();
  return()=>{document.removeEventListener("keydown",esc);releaseScroll();};
 },[onClose]);
 return <motion.div className="mk-cancel-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)onClose();}}
  initial={reduce?false:{opacity:0}} animate={{opacity:1}} exit={reduce?undefined:{opacity:0}} transition={{duration:.2}}>
  <motion.section role="dialog" aria-modal="true" aria-label={"Painel de cancelamentos de "+year} className="mk-cancel-dialog"
   initial={reduce?false:{opacity:0,y:28,scale:.965,filter:"blur(8px)"}} animate={{opacity:1,y:0,scale:1,filter:"blur(0px)"}}
   exit={reduce?undefined:{opacity:0,y:16,scale:.98,filter:"blur(5px)"}} transition={{duration:.37,ease:[.16,.75,.23,1]}}>
   <header className="mk-cancel-dialog-head"><div><span className="mk-cancel-kicker"><ShieldCheck size={14}/> INTELIGÊNCIA DE CARTEIRA</span><h2>Ativos & cancelamentos</h2><p>Visão por safra de cadastro, baseada no status contratual atual.</p></div><button type="button" aria-label="Fechar análise" className="mk-cancel-close" onClick={onClose}><X size={20}/></button></header>
   <div className="mk-cancel-scope-cards">
    {([{k:"ano" as const,label:"Ano "+year,c:data.ano},{k:"mes" as const,label:"Mês "+monthName,c:current}]).map(item=><button type="button" key={item.k} aria-pressed={scope===item.k} onClick={()=>changeScope(item.k)} className={"mk-cancel-scope-card"+(scope===item.k?" mk-cancel-scope-selected":"")}>
     <span>{item.label}</span><strong>{percent(item.c.taxa)}</strong><small>{item.c.ativos} ativos · {item.c.cancelados} cancelados</small>
    </button>)}
   </div>
   <div className="mk-cancel-dialog-main">
    <div className="mk-cancel-chart-section">
     <div className="mk-cancel-section-head"><div><span className="mk-cancel-kicker">COMPOSIÇÃO DA CARTEIRA</span><h3>{scope==="ano"?"Cadastros de "+year:"Cadastros de "+monthName}</h3></div>{scope==="mes"&&<div className="mk-cancel-month-nav"><button type="button" disabled={index===0} onClick={()=>{setIndex(i=>i-1);setFilter("todos");}} aria-label="Mês anterior"><ChevronLeft size={16}/></button><span>{monthName}</span><button type="button" disabled={index===11} onClick={()=>{setIndex(i=>i+1);setFilter("todos");}} aria-label="Mês seguinte"><ChevronRight size={16}/></button></div>}</div>
     <div className="mk-cancel-hero"><RatioRing cohort={scopeData} size="large"/><div className="mk-cancel-hero-facts"><p><strong>{scopeData.total}</strong><span>contratos classificados nesta safra</span></p><button type="button" aria-pressed={filter==="ativo"} onClick={()=>setFilter(f=>f==="ativo"?"todos":"ativo")}><i className="mk-cancel-dot is-active"/><span>Ativos</span><strong>{scopeData.ativos}</strong></button><button type="button" aria-pressed={filter==="cancelado"} onClick={()=>setFilter(f=>f==="cancelado"?"todos":"cancelado")}><i className="mk-cancel-dot is-cancelled"/><span>Cancelados</span><strong>{scopeData.cancelados}</strong></button></div></div>
     <div className="mk-cancel-audit-facts"><div><b>{scopeData.cancelamentosComData.length}</b><span>eventos com data de cancelamento comprovada no {scope==="ano"?"ano":"mês"}</span></div><div><b>{scopeData.canceladosSemData}</b><span>cancelados desta safra sem data efetiva comprovada</span></div></div>
     <p className="mk-cancel-clarity"><Info size={15}/> <span><strong>Como a taxa é calculada:</strong> cancelados hoje entre os contratos cadastrados no período ÷ ativos e cancelados hoje cadastrados no mesmo período. A taxa não indica necessariamente quantos contratos foram cancelados naquele mês.</span></p>
    </div>
    <div className="mk-cancel-timeline">
     <div className="mk-cancel-section-head"><div><span className="mk-cancel-kicker">EVOLUÇÃO MENSAL · {year}</span><h3>Comparação entre meses</h3></div><span className="mk-cancel-chart-caption">Status atual de cada safra</span></div>
     <div className="mk-cancel-monthbars" role="group" aria-label="Selecione o mês para consultar ativos e cancelados de cada safra de cadastro">
      {data.meses.map((m,i)=><button type="button" key={m.referencia} className={"mk-cancel-monthbar"+(scope==="mes"&&index===i?" mk-cancel-monthbar-active":"")}
       title={SHORT[i]+": "+m.ativos+" ativos, "+m.cancelados+" cancelados — "+percent(m.taxa)} onClick={()=>{setIndex(i);changeScope("mes");}} aria-label={"Abrir "+SHORT[i]+"; taxa "+percent(m.taxa)}>
       <span className="mk-cancel-stack">{m.total>0?<><motion.span className="mk-cancel-stack-cancel" initial={reduce?false:{scaleY:0}} animate={{scaleY:1}} transition={{duration:.52,delay:i*.025}} style={{height:m.cancelados/m.total*100+"%"}}/><motion.span className="mk-cancel-stack-active" initial={reduce?false:{scaleY:0}} animate={{scaleY:1}} transition={{duration:.52,delay:.06+i*.025}} style={{height:m.ativos/m.total*100+"%"}}/></>:<span className="mk-cancel-stack-empty"/>}</span>
       <strong>{percent(m.taxa)}</strong><small>{SHORT[i]}</small>
      </button>)}
     </div>
     <div className="mk-cancel-legend"><span><i className="mk-cancel-dot is-active"/> Ativos</span><span><i className="mk-cancel-dot is-cancelled"/> Cancelados</span><span>— Sem contratos</span></div>
     <div className="mk-cancel-evidence"><span className="mk-cancel-kicker">CANCELAMENTOS COM DATA COMPROVADA</span>{scopeData.cancelamentosComData.length===0?<p>Nenhuma transição explícita para “cancelado” identificada no histórico deste período. Isso não comprova ausência de cancelamentos.</p>:<div>{scopeData.cancelamentosComData.map(e=><div className="mk-cancel-evidence-item" key={e.clienteId+"-"+e.data}><span>{e.cliente}</span><b>{dateBR(e.data)}</b></div>)}</div>}</div>
    </div>
   </div>
   <div className="mk-cancel-roster"><div className="mk-cancel-section-head"><div><span className="mk-cancel-kicker">CLIENTES CLASSIFICADOS</span><h3>{scope==="ano"?"Safra anual":"Safra mensal"} · {scopeData.total} contratos</h3></div><label className="mk-cancel-search"><Search size={15}/><input placeholder="Buscar cliente" aria-label="Buscar cliente na safra" value={term} onChange={e=>setTerm(e.target.value)}/></label></div>
    <div className="mk-cancel-filter-row">{(["todos","ativo","cancelado"] as const).map(f=><button type="button" key={f} aria-pressed={filter===f} className={filter===f?"mk-cancel-filter-active":""} onClick={()=>setFilter(f)}>{f==="todos"?"Todos":f==="ativo"?"Ativos":"Cancelados"}</button>)}</div>
    <div className="mk-cancel-people">{people.length===0?<p>Nenhum contrato nesta seleção.</p>:people.map(p=><div key={p.id} className="mk-cancel-person"><i className={"mk-cancel-dot "+(p.status==="ativo"?"is-active":"is-cancelled")}/><strong>{p.nome}</strong><span>Cadastro {dateBR(p.cadastro)}</span><b>{p.status==="ativo"?"Ativo":"Cancelado"}</b>{p.status==="cancelado"&&<small>{p.cancelamentoComprovadoEm?"Data comprovada: "+dateBR(p.cancelamentoComprovadoEm):"Data do cancelamento não comprovada"}</small>}</div>)}</div>
   </div>
   <footer className="mk-cancel-dialog-foot"><ShieldCheck size={14}/><span>Base operacional do aplicativo Sra. Luck. Não inclui toda a carteira do CRM, contratos excluídos nem cancelamentos sem evento auditável.</span><button type="button" onClick={onClose}><ArrowLeft size={14}/> Voltar ao Marketing</button></footer>
  </motion.section>
 </motion.div>;
}
