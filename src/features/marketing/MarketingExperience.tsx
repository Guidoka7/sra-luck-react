import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Download, Info, RefreshCw, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { MarketingAnnualData,MarketingMonth } from "../../../worker/marketing-annual";
import type { CancellationCohort } from "../../../worker/marketing-cancellation";
import { CancellationCompact,CancellationExpanded } from "./MarketingCancellations";
import { MarketingSectionNav } from "./MarketingSectionNav";
import { MarketingBrand } from "./MarketingBrand";
import { MarketingThemeToggle } from "./MarketingThemeToggle";
import { useMarketingTheme } from "./useMarketingTheme";
import { calendarDays,localTodayBR,WEEKDAYS,type CalendarDay } from "./marketing-calendar";
import { monthlyReceiptProjection, type ReceiptStatus } from "./marketing-projection";
import { monthlyEligibility,monthlySurgeryFinance,totalLiberacoesDoMes } from "./marketing-context-charts";
import "./marketing-experience.css";
import "./marketing-theme.css";

const MONTHS=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const SHORT=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const BRL=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const money=(n:number)=>BRL.format(n);
const shortMoney=(n:number)=>n>=1000000?"R$ "+(n/1000000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mi":n>=1000?"R$ "+(n/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mil":money(n);
const dateBr=(d:string)=>d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4);
type Tab="recebimentos"|"solicitacoes"|"cirurgias";
type SurgeryFilter="pendente"|"paga";
type EligibilityFilter="no_ritmo"|"em_risco";
const tabs:{id:Tab;name:string}[]=[{id:"recebimentos",name:"Entradas"},{id:"solicitacoes",name:"Elegibilidade"},{id:"cirurgias",name:"Cirurgias"}];
const active=(d:CalendarDay)=>d.receiptCount+d.confirmedCount+d.overdueCount+d.eligibleCount+d.surgeriesCount>0;
function exportCsv(month:MarketingMonth,tab:Tab,query:string,receiptFilter:ReceiptStatus|null,surgeryFilter:SurgeryFilter|null,eligibilityFilter:EligibilityFilter|null){
 const headers=tab==="recebimentos"?["Cliente","Parcela","Data","Situação","Valor"]:tab==="solicitacoes"?["Cliente","Plano","Pagas","Mínimo","Data prevista","Risco"]:["Cliente","Data cirúrgica","Status","Carta de crédito","Liberação"];
 const matches=(x:{cliente:string})=>x.cliente.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"));
 const entries=tab==="recebimentos"?month.recebimentos.filter(x=>matches(x)&&(!receiptFilter||x.situacao===receiptFilter)).map(x=>[x.cliente,x.parcela,x.data,x.situacao,x.valor]):
  tab==="solicitacoes"?month.solicitacoes.filter(x=>matches(x)&&(!eligibilityFilter||x.situacao===eligibilityFilter)).map(x=>[x.cliente,x.plano,x.parcelasPagas,x.parcelasNecessarias,x.data,x.situacao]):
  month.cirurgias.filter(x=>matches(x)&&(!surgeryFilter||(surgeryFilter==="paga"?x.pagamentoConfirmado:!x.pagamentoConfirmado))).map(x=>[x.cliente,x.data,x.status,x.valorCartaCredito??"Sem valor confirmado",x.pagamentoConfirmado?"Já paga":"A liberar"]);
 const safe=(v:unknown)=>'"'+String(v??"").replace(/^\s*[=+\-@]/,m=>"'"+m).replaceAll('"','""')+'"';
 const csv="\uFEFF"+[headers,...entries].map(row=>row.map(safe).join(";")).join("\r\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="marketing-"+month.mes+"-"+tab+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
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
 const totalLiberacoes=totalLiberacoesDoMes(m);
 const events=days.filter(x=>x.inMonth&&active(x)).length;
 const isCurrent=today.slice(0,7)===m.mes;
 return <motion.button type="button" layoutId={"mk-month-"+m.mes} className={"mk-mini"+(isCurrent?" mk-mini-current":"")} onClick={onOpen} aria-label={"Abrir "+MONTHS[index]+" de "+m.mes.slice(0,4)+". A receber: "+money(m.recebimentosPrevistos)+". Liberações totais (pagas e pendentes): "+money(totalLiberacoes)+". "+events+" dias com movimento."} title={"Abrir "+MONTHS[index]}>
  <span className="mk-mini-heading"><strong>{MONTHS[index]}</strong><span className="mk-mini-heading-end">{isCurrent&&<small className="mk-mini-current-label">Mês atual</small>}<ChevronRight size={15}/></span></span>
  <span className="mk-mini-fin mk-mini-dual"><span className="mk-mini-flow mk-mini-in" title={"Valor exato a receber: "+money(m.recebimentosPrevistos)}><strong>{shortMoney(m.recebimentosPrevistos)}</strong><small>A receber</small></span><span className="mk-mini-flow mk-mini-outflow" title={"Total de cartas de crédito (pagas e pendentes): "+money(totalLiberacoes)}><strong>{shortMoney(totalLiberacoes)}</strong><small>Liberações</small></span></span>
  <span className="mk-mini-week">{WEEKDAYS.map((w,i)=><span key={i} title={w}>{w.slice(0,1)}</span>)}</span>
  <span className="mk-mini-days">{days.map(d=><span key={d.iso} className={"mk-mini-day"+(!d.inMonth?" mk-mini-out":"")+(d.iso===today?" mk-mini-today":"")} title={d.inMonth?dateBr(d.iso)+": "+d.receiptCount+" a receber, "+d.confirmedCount+" recebidos, "+d.overdueCount+" vencidos, "+d.eligibleCount+" elegíveis, "+d.surgeriesCount+" cirurgias":""}>
    {d.inMonth&&<><span className="mk-mini-number">{d.day}</span><Markers d={d}/></>}
   </span>)}</span>
  <span className="mk-mini-bottom">{events} {events===1?"dia com movimento":"dias com movimento"} <ChevronRight size={13}/></span>
 </motion.button>;
}
function MonthRecords({m,tab,query,filter,surgeryFilter,eligibilityFilter}:{m:MarketingMonth;tab:Tab;query:string;filter:ReceiptStatus|null;surgeryFilter:SurgeryFilter|null;eligibilityFilter:EligibilityFilter|null}){
 const rows=(tab==="recebimentos"?m.recebimentos:tab==="solicitacoes"?m.solicitacoes:m.cirurgias)
 .filter(r=>
   (tab!=="recebimentos"||!filter||(r as MarketingMonth["recebimentos"][number]).situacao===filter)
   &&(tab!=="cirurgias"||!surgeryFilter||((r as MarketingMonth["cirurgias"][number]).pagamentoConfirmado===(surgeryFilter==="paga")))
   &&(tab!=="solicitacoes"||!eligibilityFilter||(r as MarketingMonth["solicitacoes"][number]).situacao===eligibilityFilter)
   &&r.cliente.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
 return <div className="mk-month-list-records" role="tabpanel" aria-label="Registros deste mês">
  {rows.length===0?<div className="mk-list-empty"><CircleHelp size={23}/><strong>Nenhum registro encontrado.</strong><small>Selecione outra categoria ou ajuste os filtros.</small></div>:
  rows.map((r,i)=>{
   const rec=tab==="recebimentos"?(r as MarketingMonth["recebimentos"][number]):null;
   return <div key={rec?.id??r.cliente+r.data+i} className={"mk-compact-record"+(rec?" mk-rec-"+rec.situacao:"")}>
    <span className={"mk-compact-record-line mk-rb-"+(rec?.situacao??tab)}/>
    <div className="mk-compact-record-info"><strong>{r.cliente}</strong><small>{dateBr(r.data)} · {rec?"Parcela "+rec.parcela+" · "+(rec.situacao==="previsto"?"A receber":rec.situacao==="vencido"?"Vencido":"Recebido"):tab==="solicitacoes"?"Plano "+(r as MarketingMonth["solicitacoes"][number]).plano+"x · "+(r as MarketingMonth["solicitacoes"][number]).parcelasPagas+"/"+(r as MarketingMonth["solicitacoes"][number]).parcelasNecessarias+" pagas":(r as MarketingMonth["cirurgias"][number]).pagamentoConfirmado?"Liberação já paga":"Liberação a programar"}</small></div>
    <span className="mk-compact-record-amount">{rec?<><b>{money(rec.valor)}</b><small>{rec.situacao==="previsto"?"Pendente":rec.situacao==="vencido"?"Em atraso":"Confirmado"}</small></>:tab==="solicitacoes"?<span className="mk-record-tag">{(r as MarketingMonth["solicitacoes"][number]).situacao==="em_risco"?"Em risco":"Prevista"}</span>:<><b>{(r as MarketingMonth["cirurgias"][number]).valorCartaCredito==null?"Sem valor":money((r as MarketingMonth["cirurgias"][number]).valorCartaCredito!)}</b><small>{(r as MarketingMonth["cirurgias"][number]).pagamentoConfirmado?"Pago":"A liberar"}</small></>}</span>
   </div>;
  })}
 </div>;
}
type DonutInput={m:MarketingMonth;filter:ReceiptStatus|null;onPick:(status:ReceiptStatus)=>void;reduce:boolean|null};
const DONUT_COLOR:Record<ReceiptStatus,string>={previsto:"#b58b50",vencido:"#e36167",confirmado:"#27b38f"};
function ReceiptDonut({m,filter,onPick,reduce}:DonutInput){
 const projection=useMemo(()=>monthlyReceiptProjection(m),[m]);
 const circumference=2*Math.PI*80;
 let offset=0;
 return <aside className="mk-receipts-donut" aria-label={"Comparativo de entradas de "+m.mes}>
  <div className="mk-donut-heading"><span className="mk-kicker">PREVISÃO FINANCEIRA</span><h3>Panorama de recebimentos</h3><p>Distribuição dos valores registrados para o mês.</p></div>
  <div className="mk-donut-graphic"><svg viewBox="0 0 240 240" role="img" aria-label={"A receber "+money(projection.slices[0].amount)+", vencidos "+money(projection.slices[1].amount)+", recebidos "+money(projection.slices[2].amount)}>
   <defs><filter id="mk-donut-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>
   <circle cx="120" cy="120" r="80" fill="none" stroke="#f3e7e8" strokeWidth="24"/>
   {projection.total>0&&projection.slices.map(s=>{
    const dash=circumference*s.amount/projection.total;
    const myOffset=offset;offset+=dash;
    if(!dash)return null;
    return <motion.circle key={s.status} cx="120" cy="120" r="80" fill="none"
      stroke={DONUT_COLOR[s.status]} strokeWidth={filter===s.status?29:23} strokeLinecap="butt"
      transform="rotate(-90 120 120)" strokeDashoffset={-myOffset}
      initial={reduce?false:{strokeDasharray:"0 "+circumference,opacity:.35}}
      animate={{strokeDasharray:dash+" "+circumference,opacity:filter&&filter!==s.status?.35:1}}
      transition={{strokeDasharray:{duration:.9,ease:[.22,.65,.2,1]},opacity:{duration:.2}}}
      style={{filter:filter===s.status?"drop-shadow(0px 1px 5px "+DONUT_COLOR[s.status]+"65)":undefined}}/>;
   })}
  </svg><div className="mk-donut-center"><span>Movimentação do mês</span><strong>{shortMoney(projection.total)}</strong><small>{m.recebimentos.length} parcelas registradas</small></div></div>
  <div className="mk-donut-breakdown">{projection.slices.map(s=><button type="button" aria-pressed={filter===s.status} key={s.status} className={"mk-donut-breakdown-row"+(filter===s.status?" mk-donut-is-active":"")} onClick={()=>onPick(s.status)} title={"Filtrar "+s.label.toLowerCase()}>
   <span className="mk-donut-color" style={{backgroundColor:DONUT_COLOR[s.status]}}/><span className="mk-donut-breakdown-label">{s.label}<small>{s.count} {s.count===1?"parcela":"parcelas"}</small></span>
   <span className="mk-donut-breakdown-amount"><b>{money(s.amount)}</b><small>{s.percentage.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</small></span>
  </button>)}</div>
  <p className="mk-donut-caption"><Info size={13}/> Toque em uma categoria para filtrar a lista. Valores recebidos usam a data do pagamento; valores em aberto usam o vencimento.</p>
 </aside>;
}

function SurgeryCompare({m,reduce,selected,onSurgeryPick,onReceiptPick}:{m:MarketingMonth;reduce:boolean|null;selected:SurgeryFilter|null;onSurgeryPick:(filter:SurgeryFilter)=>void;onReceiptPick:()=>void}){
 const summary=useMemo(()=>monthlySurgeryFinance(m),[m]);
 const rows=[
  {id:"received" as const,label:"Recebidos no mês",value:summary.received,detail:"Pagamentos de parcelas confirmados neste mês",color:"green",count:m.recebimentos.filter(x=>x.situacao==="confirmado").length},
  {id:"pending" as const,label:"Liberações a programar",value:summary.pending,detail:"Cartas de cirurgias agendadas, ainda não pagas",color:"red",count:summary.pendingBookedCount},
  {id:"paid" as const,label:"Cartas já pagas",value:summary.paid,detail:"Cirurgias deste mês com pagamento confirmado",color:"purple",count:summary.paidBookedCount}
 ];
 return <aside className="mk-comparison-panel" aria-label={"Comparação entre recebimentos e cirurgias de "+m.mes}>
  <div className="mk-comparison-heading"><span className="mk-kicker">CENÁRIO CIRÚRGICO</span><h3>Entradas × liberações</h3><p>Compare o dinheiro recebido e o compromisso das cirurgias de {MONTHS[Number(m.mes.slice(5,7))-1].toLowerCase()}.</p></div>
  <div className="mk-compare-chart" role="group" aria-label="Valores em reais, mesma escala para todas as barras">
   {rows.map((r,i)=><button type="button" key={r.id} className={"mk-compare-row mk-compare-"+r.color+((r.id==="paid"&&selected==="paga")||(r.id==="pending"&&selected==="pendente")?" mk-compare-selected":"")} onClick={()=>r.id==="received"?onReceiptPick():onSurgeryPick(r.id==="paid"?"paga":"pendente")} title={r.detail}>
      <span className="mk-compare-label"><span><i className={"mk-compare-indicator mk-c-"+r.color}/><b>{r.label}</b></span><strong>{money(r.value)}</strong></span>
      <span className="mk-compare-track"><motion.span className={"mk-compare-fill mk-compare-fill-"+r.color}
       initial={reduce?false:{scaleX:0,opacity:.65}}
       animate={{scaleX:Math.min(1,r.value/summary.maxValue),opacity:1}}
       transition={{duration:.86,delay:reduce?0:.09+i*.13,ease:[.2,.8,.2,1]}}
       style={{transformOrigin:"left center"}}/></span>
      <span className="mk-compare-detail">{r.count} {r.id==="received"?"parcelas":r.id==="pending"?"cirurgias aguardando repasse":"cirurgias já pagas"}<ChevronRight size={13}/></span>
     </button>)}
  </div>
  <div className={"mk-net-projection"+(summary.coverageDifference<0?" mk-net-negative":"")}>
   <span className="mk-net-kicker">DIFERENÇA PARCIAL PROJETADA</span>
   <strong>{summary.coverageDifference<0?"−":"+"}{money(Math.abs(summary.coverageDifference))}</strong>
   <small>Recebido ({shortMoney(summary.received)}) + a receber ({shortMoney(summary.incomingForecast)}) − liberações pendentes ({shortMoney(summary.pending)}).</small>
  </div>
  {summary.missingCredits>0&&<p className="mk-compare-alert"><Info size={14}/> {summary.missingCredits} cirurgia(s) sem valor confirmado da carta. Total previsto incompleto.</p>}
  <p className="mk-compare-foot"><Info size={13}/> Comparativo de planejamento, não saldo bancário ou lucro. Recebidos seguem a data de pagamento; cartas seguem o mês da cirurgia. “Já pagas” não informa o mês em que ocorreu o repasse. Outros custos não estão incluídos.</p>
 </aside>;
}
function EligibilityCompare({m,reduce,selected,onPick}:{m:MarketingMonth;reduce:boolean|null;selected:EligibilityFilter|null;onPick:(s:EligibilityFilter)=>void}){
 const info=useMemo(()=>monthlyEligibility(m),[m]);
 const choices=[
  {id:"no_ritmo" as const,label:"No cronograma",value:info.onTrack,color:"violet",description:"Sem parcela em atraso sinalizada"},
  {id:"em_risco" as const,label:"Em risco",value:info.atRisk,color:"amber",description:"Com parcela vencida no momento da projeção"}
 ];
 return <aside className="mk-comparison-panel mk-eligibility-panel" aria-label={"Previsão de elegibilidade de "+m.mes}>
  <div className="mk-comparison-heading"><span className="mk-kicker">JORNADA DA CLIENTE</span><h3>Elegibilidade prevista</h3><p>Clientes que poderão atingir o mínimo de parcelas neste mês.</p></div>
  <div className="mk-eligibility-hero"><strong>{info.total}</strong><span>{info.total===1?"cliente projetada":"clientes projetadas"}<small>Não equivale a solicitação de liberação</small></span></div>
  <div className="mk-eligibility-track" role="img" aria-label={info.onTrack+" clientes no cronograma e "+info.atRisk+" em risco"}>
   {choices.map((item,i)=><motion.span key={item.id} className={"mk-eligibility-segment mk-segment-"+item.color} initial={reduce?false:{scaleX:0}} animate={{scaleX:1}} style={{transformOrigin:"left center",width:info.total?item.value/info.total*100+"%":"0%"}} transition={{duration:.8,delay:i*.12,ease:[.22,.8,.22,1]}} />)}
  </div>
  <div className="mk-eligibility-breakdown">{choices.map(item=><button type="button" key={item.id} aria-pressed={selected===item.id} onClick={()=>onPick(item.id)} className={"mk-eligibility-choice"+(selected===item.id?" mk-eligibility-choice-active":"")}>
    <span className={"mk-compare-indicator mk-c-"+item.color}/>
    <span><b>{item.label}</b><small>{item.description}</small></span><strong>{item.value}</strong><ChevronRight size={14}/>
  </button>)}</div>
  <div className="mk-risk-note"><strong>{info.atRiskPct.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</strong><span>das elegibilidades previstas apresentam risco por parcela vencida.</span></div>
  <p className="mk-compare-foot"><Info size={13}/> Apenas projeção conforme parcelas cadastradas. Uma cliente elegível ainda precisa solicitar liberação e cumprir os requisitos operacionais.</p>
 </aside>;
}

function MonthFocus({m,index,onBack,onMove,reduce,cancelCohort,onCancelOpen}:{m:MarketingMonth;index:number;onBack:()=>void;onMove:(d:-1|1)=>void;reduce:boolean|null;cancelCohort:CancellationCohort;onCancelOpen:()=>void}){
 const [tab,setTab]=useState<Tab>("recebimentos");
 const [query,setQuery]=useState("");
 const [filter,setFilter]=useState<ReceiptStatus|null>(null);
 const [surgeryFilter,setSurgeryFilter]=useState<SurgeryFilter|null>(null);
 const [eligibilityFilter,setEligibilityFilter]=useState<EligibilityFilter|null>(null);
 const counts={recebimentos:m.recebimentos.length,solicitacoes:m.solicitacoes.length,cirurgias:m.cirurgias.length};
 const totalLiberacoes=totalLiberacoesDoMes(m);
 const changeTab=(newTab:Tab)=>{setTab(newTab);setFilter(null);setSurgeryFilter(null);setEligibilityFilter(null);};
 const changeFilter=(s:ReceiptStatus)=>{setTab("recebimentos");setSurgeryFilter(null);setEligibilityFilter(null);setFilter(old=>old===s?null:s);};
 const selectSurgery=(s:SurgeryFilter)=>{setTab("cirurgias");setFilter(null);setEligibilityFilter(null);setSurgeryFilter(old=>old===s?null:s);};
 const selectEligibility=(s:EligibilityFilter)=>{setTab("solicitacoes");setFilter(null);setSurgeryFilter(null);setEligibilityFilter(old=>old===s?null:s);};
 return <motion.section layoutId={"mk-month-"+m.mes} className="mk-month-focus mk-month-summary" aria-label={"Resumo e projeção de "+MONTHS[index]+" de "+m.mes.slice(0,4)}>
  <div className="mk-focus-top"><div className="mk-focus-left"><button type="button" className="mk-back-year" onClick={onBack}><ArrowLeft size={17}/> Ano completo</button><span className="mk-focus-line"/><h2>{MONTHS[index]} <small>{m.mes.slice(0,4)}</small></h2></div><div className="mk-switch-month"><button type="button" onClick={()=>onMove(-1)} aria-label="Mês anterior"><ChevronLeft size={19}/></button><span>{SHORT[index]} {m.mes.slice(0,4)}</span><button type="button" onClick={()=>onMove(1)} aria-label="Próximo mês"><ChevronRight size={19}/></button></div></div>
  <div className="mk-cashflow-row">
   <article className="mk-flow-hero mk-flow-hero-in"><div className="mk-flow-intro"><span className="mk-flow-indicator"><i className="mk-dot mk-dot-incoming"/> ENTRADAS</span><strong>A receber</strong><p>Parcelas com vencimento futuro neste mês</p></div><div className="mk-flow-figure"><strong>{money(m.recebimentosPrevistos)}</strong><small>Previsão de entrada</small></div></article>
   <article className="mk-flow-hero mk-flow-hero-out"><div className="mk-flow-intro"><span className="mk-flow-indicator"><i className="mk-dot mk-dot-release"/> SAÍDAS</span><strong>Liberações</strong><p>Cartas de crédito de cirurgias agendadas, pagas e pendentes</p></div><div className="mk-flow-figure"><strong>{money(totalLiberacoes)}</strong><small>Total das cartas no mês</small></div></article>
  </div>
  <div className="mk-secondary-projections"><span><i className="mk-dot mk-dot-eligible"/> {m.solicitacoesPrevistas} clientes com elegibilidade prevista</span><span><i className="mk-dot mk-dot-surgery"/> {m.cirurgiasAgendadas} cirurgias confirmadas</span><span><CheckCircle2 size={13}/> {shortMoney(m.liberacoesPagas)} em cartas já pagas</span>{m.cirurgiasSemCarta>0&&<span className="mk-incomplete-credits"><Info size={13}/> {m.cirurgiasSemCarta} cirurgia(s) sem carta registrada: valor não incluído na projeção</span>}</div>
  <div className="mk-cancel-month-strip"><CancellationCompact cohort={cancelCohort} period={MONTHS[index].toLowerCase()+" / "+m.mes.slice(0,4)} onOpen={onCancelOpen}/></div>
  <div className="mk-month-report">
   <section className="mk-receipts-list" aria-label={"Detalhamento de "+MONTHS[index]}>
    <div className="mk-report-header"><span className="mk-kicker">DETALHAMENTO DO MÊS</span><h3>Clientes e movimentações</h3><p>Consulte os lançamentos e previsões vinculados a {MONTHS[index].toLowerCase()}.</p></div>
    <div className="mk-category-buttons" role="tablist" aria-label="Categoria de registro">
     {tabs.map(t=><button type="button" role="tab" key={t.id} aria-selected={tab===t.id} className={tab===t.id?"mk-active":""} onClick={()=>changeTab(t.id)}>{t.name} <span>{counts[t.id]}</span></button>)}
    </div>
    <div className="mk-search-export"><label><Search size={15}/><input placeholder="Buscar cliente" aria-label="Buscar cliente" value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="button" title="Exportar os registros filtrados para CSV" aria-label="Exportar CSV" onClick={()=>exportCsv(m,tab,query,filter,surgeryFilter,eligibilityFilter)}><Download size={16}/> <span>CSV</span></button></div>
    {filter&&tab==="recebimentos"&&<button type="button" className="mk-active-receipt-filter" onClick={()=>setFilter(null)}>Filtro: {filter==="confirmado"?"recebidos":filter==="vencido"?"vencidos":"a receber"} <span>× Limpar</span></button>}
    {surgeryFilter&&tab==="cirurgias"&&<button type="button" className="mk-active-receipt-filter" onClick={()=>setSurgeryFilter(null)}>Cirurgias: {surgeryFilter==="paga"?"carta já paga":"liberação pendente"} <span>× Limpar</span></button>}
    {eligibilityFilter&&tab==="solicitacoes"&&<button type="button" className="mk-active-receipt-filter" onClick={()=>setEligibilityFilter(null)}>Elegibilidade: {eligibilityFilter==="em_risco"?"em risco":"no cronograma"} <span>× Limpar</span></button>}
    <AnimatePresence mode="wait" initial={false}><motion.div key={tab+filter+surgeryFilter+eligibilityFilter} initial={reduce?false:{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0,y:-7}} transition={{duration:.17}} className="mk-scroll-list"><MonthRecords m={m} tab={tab} query={query} filter={filter} surgeryFilter={surgeryFilter} eligibilityFilter={eligibilityFilter}/></motion.div></AnimatePresence>
    <p className="mk-panel-disclaimer"><ShieldCheck size={14}/> Uma cliente elegível ainda precisa solicitar a liberação; cirurgia agendada não comprova repasse.</p>
   </section>
   <AnimatePresence mode="wait" initial={false}>
    <motion.div key={tab} className="mk-context-panel" initial={reduce?false:{opacity:0,x:22,scale:.985}} animate={{opacity:1,x:0,scale:1}} exit={reduce?undefined:{opacity:0,x:-15,scale:.985}} transition={{duration:.28,ease:[.22,.7,.25,1]}}>
      {tab==="recebimentos"?<ReceiptDonut m={m} filter={filter} onPick={changeFilter} reduce={reduce}/>:
      tab==="cirurgias"?<SurgeryCompare m={m} reduce={reduce} selected={surgeryFilter} onSurgeryPick={selectSurgery} onReceiptPick={()=>changeFilter("confirmado")}/>:
      <EligibilityCompare m={m} reduce={reduce} selected={eligibilityFilter} onPick={selectEligibility}/>}
    </motion.div>
   </AnimatePresence>
  </div>
 </motion.section>;
}
export default function MarketingExperience(){
 const { theme, toggleTheme } = useMarketingTheme();
 const today=useMemo(()=>localTodayBR(),[]);
 const [year,setYear]=useState(Number(today.slice(0,4)));
 const [index,setIndex]=useState(Number(today.slice(5,7))-1);
 const [view,setView]=useState<"year"|"month">("year");
 const [cancelOpen,setCancelOpen]=useState(false);
 const [cancelScope,setCancelScope]=useState<"ano"|"mes">("ano");
 const [cancelInitialIndex,setCancelInitialIndex]=useState(0);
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
 const openCancellation=(scope:"ano"|"mes",monthIndex:number)=>{setCancelScope(scope);setCancelInitialIndex(monthIndex);setCancelOpen(true);};
 const totals=useMemo(()=>months.reduce((a,m)=>({receipt:a.receipt+m.recebimentosPrevistos,release:a.release+totalLiberacoesDoMes(m),eligible:a.eligible+m.solicitacoesPrevistas,surgery:a.surgery+m.cirurgiasAgendadas}),{receipt:0,release:0,eligible:0,surgery:0}),[months]);
 function moveMonth(delta:-1|1){const next=index+delta;if(next<0){setIndex(11);setYear(y=>Math.max(2020,y-1));}else if(next>11){setIndex(0);setYear(y=>Math.min(2100,y+1));}else setIndex(next);}
 return <main className={`mk mk-v2 mk-theme-${theme}`} data-mk-theme={theme}><div className="mk-shell">
  <header className="mk-compact-nav"><MarketingBrand /><span className="mk-compact-nav-middle">Planejamento executivo</span><div className="mk-compact-nav-actions"><MarketingThemeToggle theme={theme} onToggle={toggleTheme}/><button type="button" title="Atualizar" aria-label="Atualizar dados" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={17}/></button><a href="/admin/visao-geral"><ArrowLeft size={15}/> Painel</a></div></header>
  <MarketingSectionNav active="previsao"/>
  <div className="mk-compact-head"><div><span className="mk-kicker"><Sparkles size={13}/> VISÃO ESTRATÉGICA</span><h1>Previsão anual <span>/ {year}</span></h1></div><div className="mk-compact-head-right">
   {view==="year"&&<div className="mk-year-controls"><button type="button" aria-label="Ano anterior" disabled={year<=2020} onClick={()=>setYear(y=>y-1)}><ChevronLeft size={18}/></button><strong>{year}</strong><button type="button" aria-label="Próximo ano" disabled={year>=2100} onClick={()=>setYear(y=>y+1)}><ChevronRight size={18}/></button></div>}
   <div className="mk-head-totals"><span className="mk-head-in"><i className="mk-dot mk-dot-incoming"/><b>{shortMoney(totals.receipt)}</b><small>a receber</small></span><span className="mk-head-out" title="Total de cartas de crédito do ano, incluindo as já pagas"><i className="mk-dot mk-dot-release"/><b>{shortMoney(totals.release)}</b><small>liberações</small></span><span><i className="mk-dot mk-dot-eligible"/><b>{totals.eligible}</b><small>elegíveis</small></span><span><i className="mk-dot mk-dot-surgery"/><b>{totals.surgery}</b><small>cirurgias</small></span></div></div></div>
  {loading?<div className="mk-fetch-state" role="status"><RefreshCw size={21} className="mk-spin"/><strong>Carregando {year}…</strong></div>:error?<div className="mk-fetch-state" role="alert"><CircleHelp size={22}/><strong>Falha ao carregar o calendário</strong><p>{error}</p><button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></div>:data&&<>
   <AnimatePresence mode="wait" initial={false}>
    {view==="year"?<motion.section key={"year-"+year} className="mk-year-calendar" initial={reduce?false:{opacity:0,scale:.985,y:8}} animate={{opacity:1,scale:1,y:0}} exit={reduce?undefined:{opacity:0,scale:.98,y:-9}} transition={{duration:.24}} aria-label={"Calendário anual de "+year}>
     <div className="mk-year-hint"><span><CalendarDays size={14}/> Selecione um mês para consultar o resumo e a projeção</span><span className="mk-year-legend"><i className="mk-dot mk-dot-incoming"/> Entradas <i className="mk-dot mk-dot-release"/> Liberações <i className="mk-dot mk-dot-eligible"/> Elegibilidade <i className="mk-dot mk-dot-surgery"/> Cirurgias</span></div>
     <div className="mk-cancel-year-strip"><CancellationCompact cohort={data.cancelamentos.ano} period={"cadastros de "+year} onOpen={()=>openCancellation("ano",index)}/></div>
     <div className="mk-new-year-grid">{months.map((m,i)=><MiniMonth key={m.mes} m={m} index={i} today={today} onOpen={()=>{setIndex(i);setView("month");}}/>)}</div>
    </motion.section>:months[index]&&<motion.div key={"focus-"+months[index].mes} initial={reduce?false:{opacity:0,scale:.985,x:20}} animate={{opacity:1,scale:1,x:0}} exit={reduce?undefined:{opacity:0,scale:.985,x:-20}} transition={{duration:.29,ease:[.2,.8,.2,1]}}><MonthFocus key={months[index].mes} m={months[index]} index={index} onBack={()=>setView("year")} onMove={moveMonth} reduce={reduce} cancelCohort={data.cancelamentos.meses[index]} onCancelOpen={()=>openCancellation("mes",index)}/></motion.div>}
   </AnimatePresence>
   <AnimatePresence>{cancelOpen&&<CancellationExpanded key="cancel-expanded" data={data.cancelamentos} initialScope={cancelScope} initialIndex={cancelInitialIndex} onClose={()=>setCancelOpen(false)}/>}</AnimatePresence>
   <footer className="mk-compact-footer"><span><ShieldCheck size={13}/> Carteira Sra. Luck: {data.coverage.clientes} clientes, {data.coverage.boletos} parcelas</span><span>Atualizado: {new Date(data.geradoEm).toLocaleString("pt-BR")}</span></footer><p className="mk-coverage-note">A projeção considera somente a carteira cadastrada no aplicativo, não todos os registros do CRM. Liberações exibem a carta comprometida no agendamento (menos valores já pagos), não um repasse final auditado. {data.coverage.regraDiferente>0?data.coverage.regraDiferente+" contrato(s) com percentual específico precisam de revisão.":""}</p>
  </>}
 </div></main>;
}