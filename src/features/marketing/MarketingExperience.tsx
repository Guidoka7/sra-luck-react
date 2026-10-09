import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Download, Info, RefreshCw, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { MarketingAnnualData,MarketingMonth } from "../../../worker/marketing-annual";
import { calendarDays,dailyEvents,firstRelevantDay,localTodayBR,WEEKDAYS,type CalendarDay } from "./marketing-calendar";
import "./marketing-experience.css";

const MONTHS=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const SHORT=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const BRL=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const money=(n:number)=>BRL.format(n);
const shortMoney=(n:number)=>n>=1000000?"R$ "+(n/1000000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mi":n>=1000?"R$ "+(n/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mil":money(n);
const dateBr=(d:string)=>d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4);
type Tab="recebimentos"|"solicitacoes"|"cirurgias";
type Scope="mes"|"dia";
const tabs:{id:Tab;name:string}[]=[{id:"recebimentos",name:"Entradas"},{id:"solicitacoes",name:"Elegibilidade"},{id:"cirurgias",name:"Cirurgias"}];
const active=(d:CalendarDay)=>d.receiptCount+d.confirmedCount+d.overdueCount+d.eligibleCount+d.surgeriesCount>0;
function exportCsv(month:MarketingMonth,tab:Tab,scope:Scope,day:string){
 const headers=tab==="recebimentos"?["Cliente","Parcela","Data","Situação","Valor"]:tab==="solicitacoes"?["Cliente","Plano","Pagas","Mínimo","Data prevista","Risco"]:["Cliente","Data cirúrgica","Status"];
 const list=tab==="recebimentos"?month.recebimentos.map(x=>[x.cliente,x.parcela,x.data,x.situacao,x.valor]):tab==="solicitacoes"?month.solicitacoes.map(x=>[x.cliente,x.plano,x.parcelasPagas,x.parcelasNecessarias,x.data,x.situacao]):month.cirurgias.map(x=>[x.cliente,x.data,x.status]);
 const rows=scope==="dia"?list.filter(x=>x[tab==="recebimentos"?2:tab==="solicitacoes"?4:1]===day):list;
 const safe=(v:unknown)=>'"'+String(v??"").replace(/^\s*[=+\-@]/,m=>"'"+m).replaceAll('"','""')+'"';
 const csv="\uFEFF"+[headers,...rows].map(row=>row.map(safe).join(";")).join("\r\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="marketing-"+(scope==="dia"?day:month.mes)+"-"+tab+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Markers({d}:{d:CalendarDay}){
 return <span className="mk-cal-markers" aria-hidden="true">
  {d.receiptCount>0&&<i className="mk-mark-in" title="Recebimento previsto"/>}
  {d.confirmedCount>0&&<i className="mk-mark-paid" title="Recebimento confirmado"/>}
  {d.overdueCount>0&&<i className="mk-mark-late" title="Recebimento vencido"/>}
  {d.eligibleCount>0&&<i className="mk-mark-eligible" title="Elegibilidade prevista"/>}
  {d.surgeriesCount>0&&<i className="mk-mark-surgery" title="Cirurgia agendada"/>}
 </span>;
}
function MiniMonth({m,index,onOpen,today}:{m:MarketingMonth;index:number;onOpen:()=>void;today:string}){
 const days=useMemo(()=>calendarDays(m),[m]);
 const events=days.filter(x=>x.inMonth&&active(x)).length;
 return <motion.button type="button" layoutId={"mk-month-"+m.mes} className="mk-mini" onClick={onOpen} aria-label={"Abrir "+MONTHS[index]+" de "+m.mes.slice(0,4)} title={"Abrir "+MONTHS[index]}>
  <span className="mk-mini-heading"><strong>{MONTHS[index]}</strong><ChevronRight size={14}/></span>
  <span className="mk-mini-fin"><strong>{shortMoney(m.recebimentosPrevistos)}</strong><span>a receber</span><span className="mk-mini-counts"><i className="mk-dot mk-dot-eligible"/>{m.solicitacoesPrevistas}<i className="mk-dot mk-dot-surgery"/>{m.cirurgiasAgendadas}</span></span>
  <span className="mk-mini-week">{WEEKDAYS.map((w,i)=><span key={i}>{w.slice(0,1)}</span>)}</span>
  <span className="mk-mini-days">{days.map(d=><span key={d.iso} className={"mk-mini-day"+(!d.inMonth?" mk-mini-out":"")+(d.iso===today?" mk-mini-today":"")} title={d.inMonth?dateBr(d.iso)+": "+d.receiptCount+" a receber, "+d.confirmedCount+" recebidos, "+d.eligibleCount+" elegíveis, "+d.surgeriesCount+" cirurgias":""}>
    {d.inMonth&&<><span className="mk-mini-number">{d.day}</span><Markers d={d}/></>}
   </span>)}</span>
  <span className="mk-mini-bottom">{events} {events===1?"dia com movimento":"dias com movimento"} <ChevronRight size={13}/></span>
 </motion.button>;
}
function EventPills({d}:{d:CalendarDay}){
 return <span className="mk-event-pills">
  {d.receiptCount>0&&<span className="mk-pill mk-pill-in"><i/>{shortMoney(d.receiptValue)} <b>· {d.receiptCount}</b></span>}
  {d.confirmedCount>0&&<span className="mk-pill mk-pill-paid"><i/>Recebido {shortMoney(d.confirmedValue)}</span>}
  {d.overdueCount>0&&<span className="mk-pill mk-pill-late"><i/>Vencido {shortMoney(d.overdueValue)}</span>}
  {d.eligibleCount>0&&<span className="mk-pill mk-pill-eligible"><i/>{d.eligibleCount} {d.eligibleCount===1?"elegível":"elegíveis"}</span>}
  {d.surgeriesCount>0&&<span className="mk-pill mk-pill-surgery"><i/>{d.surgeriesCount} {d.surgeriesCount===1?"cirurgia":"cirurgias"}</span>}
 </span>;
}
function DayCell({d,selected,today,onPick}:{d:CalendarDay;selected:boolean;today:string;onPick:()=>void}){
 return <button type="button" disabled={!d.inMonth} onClick={onPick} aria-pressed={selected} aria-label={dateBr(d.iso)+": "+d.receiptCount+" recebimentos previstos, "+d.confirmedCount+" confirmados, "+d.eligibleCount+" elegibilidades, "+d.surgeriesCount+" cirurgias"} className={"mk-big-day"+(!d.inMonth?" mk-big-out":"")+(selected?" mk-big-selected":"")+(today===d.iso?" mk-big-today":"")}>
  <span className="mk-big-number">{d.day}</span>{d.inMonth&&<EventPills d={d}/>}
 </button>;
}
function MonthRecords({m,tab,scope,day,query}:{m:MarketingMonth;tab:Tab;scope:Scope;day:string;query:string}){
 const rows=(tab==="recebimentos"?m.recebimentos:tab==="solicitacoes"?m.solicitacoes:m.cirurgias).filter(r=>(scope==="mes"||r.data===day)&&r.cliente.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
 return <div className="mk-list-records" role="tabpanel" aria-label="Registros do período">
  {rows.length===0?<div className="mk-list-empty"><CircleHelp size={22}/><strong>Sem registros neste período.</strong><small>{query?"Tente outro nome.":"Escolha outra categoria ou data."}</small></div>:
   rows.map((r,i)=><div key={tab==="recebimentos"?(r as MarketingMonth["recebimentos"][number]).id:r.cliente+r.data+i} className="mk-list-row"><span className={"mk-row-bar mk-rb-"+tab}/><div><strong>{r.cliente}</strong><small>{dateBr(r.data)} · {tab==="recebimentos"?"Parcela "+(r as MarketingMonth["recebimentos"][number]).parcela:tab==="solicitacoes"?"Plano "+(r as MarketingMonth["solicitacoes"][number]).plano+"x · "+(r as MarketingMonth["solicitacoes"][number]).parcelasPagas+"/"+(r as MarketingMonth["solicitacoes"][number]).parcelasNecessarias+" pagas":"Cirurgia agendada"}</small></div><span className="mk-list-value">{tab==="recebimentos"?<><b>{shortMoney((r as MarketingMonth["recebimentos"][number]).valor)}</b><small>{(r as MarketingMonth["recebimentos"][number]).situacao}</small></>:tab==="solicitacoes"?(r as MarketingMonth["solicitacoes"][number]).situacao==="em_risco"?"Em risco":"Prevista":<CheckCircle2 size={17}/>}</span></div>)
  }
 </div>;
}
function MonthFocus({m,index,today,onBack,onMove,reduce}:{m:MarketingMonth;index:number;today:string;onBack:()=>void;onMove:(d:-1|1)=>void;reduce:boolean|null}){
 const days=useMemo(()=>calendarDays(m),[m]);
 const [day,setDay]=useState(()=>firstRelevantDay(days,today));
 const [scope,setScope]=useState<Scope>("mes");
 const [tab,setTab]=useState<Tab>("recebimentos");
 const [query,setQuery]=useState("");
 const n=days.find(x=>x.iso===day&&x.inMonth)?.day??1;
 const ev=dailyEvents(m,day);
 return <motion.section layoutId={"mk-month-"+m.mes} className="mk-month-focus">
  <div className="mk-focus-top"><div className="mk-focus-left"><button type="button" className="mk-back-year" onClick={onBack}><ArrowLeft size={17}/> Ano completo</button><span className="mk-focus-line"/><h2>{MONTHS[index]} <small>{m.mes.slice(0,4)}</small></h2></div><div className="mk-switch-month"><button type="button" onClick={()=>onMove(-1)} aria-label="Mês anterior"><ChevronLeft size={19}/></button><span>{SHORT[index]} {m.mes.slice(0,4)}</span><button type="button" onClick={()=>onMove(1)} aria-label="Próximo mês"><ChevronRight size={19}/></button></div></div>
  <div className="mk-month-stats"><article><span><i className="mk-dot mk-dot-receipt"/> Recebimentos previstos</span><strong>{money(m.recebimentosPrevistos)}</strong><small>Parcelas ainda a vencer</small></article><article><span><i className="mk-dot mk-dot-eligible"/> Elegibilidade prevista</span><strong>{m.solicitacoesPrevistas} <em>clientes</em></strong><small>Podem atingir o mínimo</small></article><article><span><i className="mk-dot mk-dot-surgery"/> Cirurgias agendadas</span><strong>{m.cirurgiasAgendadas} <em>clientes</em></strong><small>Datas registradas</small></article><article className="mk-month-extra"><span>Já recebido</span><strong>{shortMoney(m.recebimentosConfirmados)}</strong><small>Vencidos: {shortMoney(m.vencidos)}</small></article></div>
  <div className="mk-month-workspace"><div className="mk-big-calendar">
    <div className="mk-big-week">{WEEKDAYS.map((w,i)=><span key={i}>{w}</span>)}</div>
    <div className="mk-big-grid">{days.map(d=><DayCell key={d.iso} d={d} today={today} selected={scope==="dia"&&d.iso===day} onPick={()=>{setDay(d.iso);setScope("dia");}}/>)}</div>
    <div className="mk-big-legend"><span><i className="mk-dot mk-dot-receipt"/>A receber</span><span><i className="mk-dot mk-dot-confirmed"/>Recebido</span><span><i className="mk-dot mk-dot-overdue"/>Vencido</span><span><i className="mk-dot mk-dot-eligible"/>Elegibilidade</span><span><i className="mk-dot mk-dot-surgery"/>Cirurgias</span></div>
   </div><aside className="mk-focus-panel">
    <div className="mk-panel-title"><span className="mk-kicker">DETALHAMENTO</span><h3>{scope==="mes"?MONTHS[index]+" completo":String(n).padStart(2,"0")+" de "+MONTHS[index]}</h3><small>{scope==="mes"?"Registros previstos e confirmados do mês":ev.receipts.length+ev.eligibilities.length+ev.surgeries.length+" registros nesse dia"}</small></div>
    <div className="mk-scope-buttons"><button type="button" aria-pressed={scope==="mes"} className={scope==="mes"?"mk-active":""} onClick={()=>setScope("mes")}>Mês completo</button><button type="button" aria-pressed={scope==="dia"} className={scope==="dia"?"mk-active":""} onClick={()=>setScope("dia")}>Dia {n}</button></div>
    <div className="mk-category-buttons" role="tablist" aria-label="Categoria dos registros">{tabs.map(t=><button type="button" role="tab" key={t.id} aria-selected={tab===t.id} className={tab===t.id?"mk-active":""} onClick={()=>setTab(t.id)}>{t.name}</button>)}</div>
    <div className="mk-search-export"><label><Search size={14}/><input placeholder="Buscar cliente" aria-label="Buscar cliente" value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="button" aria-label="Exportar CSV" title="Exportar CSV" onClick={()=>exportCsv(m,tab,scope,day)}><Download size={15}/></button></div>
    <AnimatePresence mode="wait" initial={false}><motion.div key={tab+scope+day} initial={reduce?false:{opacity:0,x:6}} animate={{opacity:1,x:0}} exit={reduce?undefined:{opacity:0,x:-6}} transition={{duration:.16}}><MonthRecords m={m} tab={tab} scope={scope} day={day} query={query}/></motion.div></AnimatePresence>
    <p className="mk-panel-disclaimer"><Info size={13}/> Elegibilidade não significa solicitação ou liberação financeira efetiva.</p>
   </aside></div>
 </motion.section>;
}
export default function MarketingExperience(){
 const today=useMemo(()=>localTodayBR(),[]);
 const [year,setYear]=useState(Number(today.slice(0,4)));
 const [index,setIndex]=useState(Number(today.slice(5,7))-1);
 const [view,setView]=useState<"year"|"month">("year");
 const [data,setData]=useState<MarketingAnnualData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [revision,setRevision]=useState(0);
 const reduce=useReducedMotion();
 useEffect(()=>{
  const ctrl=new AbortController();setLoading(true);setError("");setData(null);
  fetch("/api/admin/marketing/anual?ano="+year,{credentials:"same-origin",cache:"no-store",signal:ctrl.signal})
   .then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.erro||"Não foi possível carregar o calendário.");if(j.source!=="sra_luck_operacional"||!Array.isArray(j.meses)||j.meses.length!==12)throw Error("Resposta inesperada do servidor.");return j as MarketingAnnualData;})
   .then(j=>{if(!ctrl.signal.aborted)setData(j);})
   .catch(e=>{if(!ctrl.signal.aborted&&e?.name!=="AbortError")setError(e instanceof Error?e.message:"Falha na conexão.");})
   .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
  return()=>ctrl.abort();
 },[year,revision]);
 const months=data?.meses??[];
 const totals=useMemo(()=>months.reduce((a,m)=>({receipt:a.receipt+m.recebimentosPrevistos,eligible:a.eligible+m.solicitacoesPrevistas,surgery:a.surgery+m.cirurgiasAgendadas}),{receipt:0,eligible:0,surgery:0}),[months]);
 function moveMonth(delta:-1|1){const next=index+delta;if(next<0){setIndex(11);setYear(y=>Math.max(2020,y-1));}else if(next>11){setIndex(0);setYear(y=>Math.min(2100,y+1));}else setIndex(next);}
 return <main className="mk mk-v2"><div className="mk-shell">
  <header className="mk-compact-nav"><div className="mk-brand"><span className="mk-brand-crest">S.</span><span><b>SRA. LUCK</b><small>MARKETING · INTELIGÊNCIA</small></span></div><span className="mk-compact-nav-middle">Planejamento executivo</span><div className="mk-compact-nav-actions"><button type="button" title="Atualizar" aria-label="Atualizar dados" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={17}/></button><a href="/admin/visao-geral"><ArrowLeft size={15}/> Painel</a></div></header>
  <div className="mk-compact-head"><div><span className="mk-kicker"><Sparkles size={13}/> VISÃO ESTRATÉGICA</span><h1>Previsão anual <span>/ {year}</span></h1></div><div className="mk-compact-head-right">
   {view==="year"&&<div className="mk-year-controls"><button type="button" aria-label="Ano anterior" disabled={year<=2020} onClick={()=>setYear(y=>y-1)}><ChevronLeft size={18}/></button><strong>{year}</strong><button type="button" aria-label="Próximo ano" disabled={year>=2100} onClick={()=>setYear(y=>y+1)}><ChevronRight size={18}/></button></div>}
   <div className="mk-head-totals"><span><i className="mk-dot mk-dot-receipt"/><b>{shortMoney(totals.receipt)}</b><small>a receber</small></span><span><i className="mk-dot mk-dot-eligible"/><b>{totals.eligible}</b><small>elegíveis</small></span><span><i className="mk-dot mk-dot-surgery"/><b>{totals.surgery}</b><small>cirurgias</small></span></div></div></div>
  {loading?<div className="mk-fetch-state" role="status"><RefreshCw size={21} className="mk-spin"/><strong>Carregando {year}…</strong></div>:error?<div className="mk-fetch-state" role="alert"><CircleHelp size={22}/><strong>Falha ao carregar o calendário</strong><p>{error}</p><button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></div>:data&&<>
   <AnimatePresence mode="wait" initial={false}>
    {view==="year"?<motion.section key={"year-"+year} className="mk-year-calendar" initial={reduce?false:{opacity:0,scale:.985,y:8}} animate={{opacity:1,scale:1,y:0}} exit={reduce?undefined:{opacity:0,scale:.98,y:-9}} transition={{duration:.24}} aria-label={"Calendário anual de "+year}>
     <div className="mk-year-hint"><span><CalendarDays size={14}/> Selecione um mês para ampliar</span><span className="mk-year-legend"><i className="mk-dot mk-dot-receipt"/> Recebimentos <i className="mk-dot mk-dot-eligible"/> Elegibilidade <i className="mk-dot mk-dot-surgery"/> Cirurgias</span></div>
     <div className="mk-new-year-grid">{months.map((m,i)=><MiniMonth key={m.mes} m={m} index={i} today={today} onOpen={()=>{setIndex(i);setView("month");}}/>)}</div>
    </motion.section>:months[index]&&<motion.div key={"focus-"+months[index].mes} initial={reduce?false:{opacity:0,scale:.985,x:20}} animate={{opacity:1,scale:1,x:0}} exit={reduce?undefined:{opacity:0,scale:.985,x:-20}} transition={{duration:.29,ease:[.2,.8,.2,1]}}><MonthFocus key={months[index].mes} m={months[index]} index={index} today={today} onBack={()=>setView("year")} onMove={moveMonth} reduce={reduce}/></motion.div>}
   </AnimatePresence>
   <footer className="mk-compact-footer"><span><ShieldCheck size={13}/> Carteira Sra. Luck: {data.coverage.clientes} clientes, {data.coverage.boletos} parcelas</span><span>Atualizado: {new Date(data.geradoEm).toLocaleString("pt-BR")}</span></footer><p className="mk-coverage-note">A projeção considera somente a carteira cadastrada no aplicativo, não todos os registros do CRM. Cirurgias são quantidades, não valores de repasse. {data.coverage.regraDiferente>0?data.coverage.regraDiferente+" contrato(s) com percentual específico precisam de revisão.":""}</p>
  </>}
 </div></main>;
}