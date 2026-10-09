import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownRight, ArrowLeft, ArrowRight, CalendarDays, Check, ChevronLeft,
  ChevronRight, CircleHelp, Download, Info, RefreshCw, Search,
  ShieldCheck, Sparkles, TrendingUp, WalletCards
} from "lucide-react";
import type { MarketingAnnualData,MarketingMonth } from "../../../worker/marketing-annual";
import "./marketing-experience.css";

const MONTHS=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const SHORT=["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
const BRL=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:2});
const INT=new Intl.NumberFormat("pt-BR");
const money=(n:number)=>BRL.format(n);
const shortMoney=(n:number)=>n>=1000000?"R$ "+(n/1000000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mi":n>=1000?"R$ "+(n/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mil":money(n);
const dateBr=(d:string)=>d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4);
type Tab="recebimentos"|"solicitacoes"|"cirurgias";
type Metric="entrada"|"solicitacao"|"cirurgia";
const SERIES=[
 {id:"entrada" as const,label:"Recebimentos previstos",short:"Entradas",unit:"R$",note:"Parcelas ainda a vencer"},
 {id:"solicitacao" as const,label:"Solicitações potenciais",short:"Elegibilidade",unit:"clientes",note:"Clientes que devem atingir o mínimo"},
 {id:"cirurgia" as const,label:"Cirurgias agendadas",short:"Cirurgias",unit:"clientes",note:"Datas cirúrgicas registradas"}
];
const metric=(m:MarketingMonth,id:Metric)=>id==="entrada"?m.recebimentosPrevistos:id==="solicitacao"?m.solicitacoesPrevistas:m.cirurgiasAgendadas;
function CsvButton({month,tab}:{month:MarketingMonth;tab:Tab}){
 function download(){
  const headers=tab==="recebimentos"?["Cliente","Parcela","Data","Situação","Valor"]:tab==="solicitacoes"?["Cliente","Plano","Pagas","Mínimo","Data prevista","Risco"]:["Cliente","Data cirúrgica","Status"];
  const data=tab==="recebimentos"?month.recebimentos.map(x=>[x.cliente,x.parcela,x.data,x.situacao,x.valor]):
   tab==="solicitacoes"?month.solicitacoes.map(x=>[x.cliente,x.plano,x.parcelasPagas,x.parcelasNecessarias,x.data,x.situacao]):
    month.cirurgias.map(x=>[x.cliente,x.data,x.status]);
  const escape=(v:unknown)=>'"'+String(v??"").replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const csv="\uFEFF"+[headers,...data].map(row=>row.map(escape).join(";")).join("\r\n");
  const href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=href;a.download="marketing-"+month.mes+"-"+tab+".csv";a.click();URL.revokeObjectURL(href);
 }
 return <button type="button" className="mk-export" onClick={download} title="Exportar os registros apresentados"><Download size={15}/> Exportar CSV</button>;
}
function Legend(){return <div className="mk-legend">{SERIES.map(x=><div key={x.id}><span className={"mk-dot mk-"+x.id}/><strong>{x.short}</strong><small>{x.unit}</small></div>)}</div>;}
function Chart({months,onPick,active}:{months:MarketingMonth[];onPick:(i:number)=>void;active:number}){
 const maxima=SERIES.map(s=>Math.max(1,...months.map(m=>metric(m,s.id))));
 return <section className="mk-chart-area" aria-label="Tendências da previsão anual">
  <header><div><span className="mk-kicker">CENÁRIO DO ANO</span><h2>O ano em perspectiva.</h2><p>Três movimentos para planejar o próximo passo.</p></div><span className="mk-chart-asterisk"><Info size={14}/> Escala independente por indicador</span></header>
  <Legend/>
  <div className="mk-chart">
   {months.map((m,i)=><button key={m.mes} type="button" className={"mk-chart-col"+(i===active?" mk-chart-selected":"")} onClick={()=>onPick(i)} title={MONTHS[i]+": "+shortMoney(m.recebimentosPrevistos)+"; "+m.solicitacoesPrevistas+" elegíveis; "+m.cirurgiasAgendadas+" cirurgias"}>
    <span className="mk-chart-bars">{SERIES.map((s,j)=><i key={s.id} className={"mk-chart-bar mk-"+s.id} style={{height:Math.max(metric(m,s.id)>0?5:1,metric(m,s.id)/maxima[j]*100)+"%"}} />)}</span>
    <span className="mk-chart-month">{SHORT[i]}</span>
   </button>)}
  </div>
 </section>;
}
function MonthCard({m,i,active,onPick,maxes}:{m:MarketingMonth;i:number;active:boolean;onPick:()=>void;maxes:number[]}){
 return <motion.button type="button" layout initial={{opacity:0,y:13}} animate={{opacity:1,y:0}} transition={{duration:.36,delay:i*.025}}
  className={"mk-month"+(active?" mk-month-active":"")} onClick={onPick} aria-pressed={active} aria-label={"Abrir detalhes de "+MONTHS[i]+" de "+m.mes.slice(0,4)}>
  <span className="mk-month-top"><span><i>{String(i+1).padStart(2,"0")}</i><strong>{MONTHS[i]}</strong></span><ChevronRight size={17}/></span>
  <span className="mk-month-money">{shortMoney(m.recebimentosPrevistos)}</span>
  <span className="mk-month-money-label">Entradas previstas</span>
  <span className="mk-month-bars">
   {SERIES.map((s,j)=><span key={s.id} className="mk-month-series"><i className={"mk-tiny-bar mk-"+s.id} style={{width:Math.max(metric(m,s.id)>0?3:0,metric(m,s.id)/maxes[j]*100)+"%"}}/><span>{s.id==="entrada"?"R$":INT.format(metric(m,s.id))}</span></span>)}
  </span>
  <span className="mk-month-footer"><span><i className="mk-dot mk-solicitacao"/>{m.solicitacoesPrevistas} elegíveis</span><span><i className="mk-dot mk-cirurgia"/>{m.cirurgiasAgendadas} cirurgias</span></span>
 </motion.button>;
}
function MonthDetails({month,index}:{month:MarketingMonth;index:number}){
 const [tab,setTab]=useState<Tab>("recebimentos");
 const [q,setQ]=useState("");
 useEffect(()=>{setTab("recebimentos");setQ("");},[month.mes]);
 const rows=tab==="recebimentos"?month.recebimentos:tab==="solicitacoes"?month.solicitacoes:month.cirurgias;
 const found=rows.filter(x=>x.cliente.toLocaleLowerCase("pt-BR").includes(q.toLocaleLowerCase("pt-BR")));
 const selection=[{id:"recebimentos" as const,label:"Recebimentos",count:month.recebimentos.length},{id:"solicitacoes" as const,label:"Elegibilidade",count:month.solicitacoesPrevistas},{id:"cirurgias" as const,label:"Cirurgias",count:month.cirurgiasAgendadas}];
 return <section className="mk-detail" id="mk-detalhes" aria-label={"Detalhes de "+MONTHS[index]}>
  <div className="mk-detail-head"><div><span className="mk-kicker">DENTRO DO MÊS</span><h2>{MONTHS[index]} <span>{month.mes.slice(0,4)}</span></h2><p>Abra cada indicador para conferir os registros que formam a previsão.</p></div><span className="mk-detail-stamp"><CalendarDays size={20}/></span></div>
  <div className="mk-detail-metrics">
   <div><span>Entradas previstas</span><strong>{money(month.recebimentosPrevistos)}</strong></div>
   <div><span>Elegibilidade</span><strong>{month.solicitacoesPrevistas} <small>clientes</small></strong></div>
   <div><span>Cirurgias marcadas</span><strong>{month.cirurgiasAgendadas} <small>clientes</small></strong></div>
  </div>
  <div className="mk-detail-extra"><span><Check size={13}/> Confirmados: {money(month.recebimentosConfirmados)}</span><span><ArrowDownRight size={13}/> Vencidos: {money(month.vencidos)}</span></div>
  <div className="mk-tabs" role="tablist" aria-label="Detalhamento do mês">
   {selection.map(t=><button key={t.id} type="button" role="tab" aria-selected={tab===t.id} onClick={()=>setTab(t.id)} className={tab===t.id?"mk-tab-active":""}>{t.label}<span>{t.count}</span></button>)}
  </div>
  <div className="mk-detail-actions"><label className="mk-search"><Search size={14}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente no detalhamento"/></label><CsvButton month={month} tab={tab}/></div>
  <AnimatePresence mode="wait"><motion.div key={tab} initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-7}} transition={{duration:.18}} className="mk-detail-rows" role="tabpanel">
   {found.length===0?<div className="mk-empty"><CircleHelp size={24}/><strong>Nenhum registro neste recorte.</strong><p>{q?"Tente outro termo de busca.":"Não há registros desta categoria no mês selecionado."}</p></div>:
   found.map((row,i)=><div className="mk-record" key={tab==="recebimentos"?(row as MarketingAnnualData["meses"][number]["recebimentos"][number]).id:row.cliente+row.data+String(i)}>
    <span className={"mk-record-icon mk-rec-"+tab}>{tab==="recebimentos"?<WalletCards size={16}/>:tab==="solicitacoes"?<TrendingUp size={16}/>:<CalendarDays size={16}/>}</span>
    <div className="mk-record-body"><strong>{row.cliente}</strong>
     {tab==="recebimentos"?<small>Parcela {(row as MarketingMonth["recebimentos"][number]).parcela} · {dateBr(row.data)} · {(row as MarketingMonth["recebimentos"][number]).situacao}</small>:
      tab==="solicitacoes"?<small>Plano {(row as MarketingMonth["solicitacoes"][number]).plano}x · {(row as MarketingMonth["solicitacoes"][number]).parcelasPagas}/{(row as MarketingMonth["solicitacoes"][number]).parcelasNecessarias} pagas · {dateBr(row.data)}</small>:
      <small>Cirurgia registrada para {dateBr(row.data)} · agendada</small>}
    </div>
    <div className="mk-record-right">{tab==="recebimentos"?<strong>{money((row as MarketingMonth["recebimentos"][number]).valor)}</strong>:
      tab==="solicitacoes"?<span className={"mk-risk "+((row as MarketingMonth["solicitacoes"][number]).situacao==="em_risco"?"mk-risk-alert":"")}>{(row as MarketingMonth["solicitacoes"][number]).situacao==="em_risco"?"Em risco":"No cronograma"}</span>:
      <span className="mk-risk">Confirmada</span>}
    </div>
   </div>)}
  </motion.div></AnimatePresence>
  <p className="mk-detail-foot"><ShieldCheck size={14}/> As previsões mudam com pagamentos, suspensão de parcelas e alterações de agenda. Uma cliente elegível ainda precisa efetivamente solicitar a liberação.</p>
 </section>;
}

export default function MarketingExperience(){
 const [year,setYear]=useState(new Date().getFullYear());
 const [month,setMonth]=useState(new Date().getMonth());
 const [data,setData]=useState<MarketingAnnualData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);setError("");setData(null);
  fetch("/api/admin/marketing/anual?ano="+year,{credentials:"same-origin",cache:"no-store",signal:ctrl.signal})
   .then(async r=>{const x=await r.json();if(!r.ok)throw new Error(x.erro||"Não foi possível consultar os dados.");if(x.source!=="sra_luck_operacional"||!Array.isArray(x.meses)||x.meses.length!==12)throw Error("Formato inesperado da previsão.");return x as MarketingAnnualData;})
   .then(v=>{if(!ctrl.signal.aborted)setData(v);})
   .catch(e=>{if(!ctrl.signal.aborted&&e?.name!=="AbortError")setError(e instanceof Error?e.message:"Erro de conexão.");})
   .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
  return ()=>ctrl.abort();
 },[year,revision]);
 const months=data?.meses??[];
 const totals=useMemo(()=>months.reduce((a,m)=>({entrada:a.entrada+m.recebimentosPrevistos,solicitacao:a.solicitacao+m.solicitacoesPrevistas,cirurgia:a.cirurgia+m.cirurgiasAgendadas}),{entrada:0,solicitacao:0,cirurgia:0}),[months]);
 const maxes=SERIES.map(s=>Math.max(1,...months.map(m=>metric(m,s.id))));
 function pick(i:number){setMonth(i);requestAnimationFrame(()=>document.getElementById("mk-detalhes")?.scrollIntoView({behavior:"smooth",block:"start"}));}
 return <main className="mk">
  <div className="mk-shell">
   <header className="mk-nav"><div className="mk-brand"><span className="mk-brand-crest">S.</span><span><b>SRA. LUCK</b><small>INTELIGÊNCIA DE NEGÓCIOS</small></span></div><div className="mk-nav-actions"><a href="/admin/visao-geral"><ArrowLeft size={15}/> Voltar ao painel</a><span className="mk-live"><i/> Visão de planejamento</span></div></header>
   <div className="mk-subnav"><span className="mk-active-section"><CalendarDays size={15}/> Previsão anual</span><span className="mk-section-hint">Planejamento executivo</span></div>
   <div className="mk-header"><div><span className="mk-kicker"><Sparkles size={15}/> MARKETING / PLANEJAMENTO</span><h1>O futuro, mês a mês<span>.</span></h1><p>Antecipe os recebimentos, visualize quando as clientes poderão solicitar liberação e acompanhe as cirurgias já agendadas.</p></div><div className="mk-year"><span>ANO DE ANÁLISE</span><div><button type="button" onClick={()=>setYear(y=>Math.max(2020,y-1))} disabled={year<=2020} aria-label="Ano anterior"><ChevronLeft size={20}/></button><strong>{year}</strong><button type="button" onClick={()=>setYear(y=>Math.min(2100,y+1))} disabled={year>=2100} aria-label="Próximo ano"><ChevronRight size={20}/></button></div><button type="button" className="mk-refresh" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={14}/> Atualizar dados</button></div></div>
   <div className="mk-explainer"><Info size={17}/><span><strong>Três informações diferentes.</strong> Entradas são valores em reais; elegibilidade é a previsão de quem atingirá o mínimo de parcelas; cirurgias são datas registradas. Não tratamos essas quantidades como dinheiro efetivamente liberado.</span></div>
   {loading?<div className="mk-fetch-state" role="status"><RefreshCw className="mk-spin" size={24}/><strong>Construindo o calendário de {year}…</strong><p>Consultando a carteira e as datas registradas.</p></div>:
    error?<div className="mk-fetch-state mk-error" role="alert"><CircleHelp size={27}/><strong>Não foi possível carregar o Marketing</strong><p>{error}</p><button type="button" onClick={()=>setRevision(x=>x+1)}>Tentar novamente <ArrowRight size={16}/></button></div>:
    data&&<><div className="mk-summary" aria-label="Resumo do ano">
      {SERIES.map(s=><article key={s.id} className={"mk-summary-item mk-summary-"+s.id}><div className="mk-summary-label"><i className={"mk-dot mk-"+s.id}/><span>{s.label}</span></div><strong>{s.id==="entrada"?money(totals.entrada):INT.format(totals[s.id])}</strong><p>{s.note}</p></article>)}
     </div>

     <section className="mk-calendar"><header><div><span className="mk-kicker">PREVISÃO ANUAL</span><h2>Explore cada mês.</h2><p>Selecione um cartão para conferir as clientes, vencimentos e datas que compõem os indicadores.</p></div><div className="mk-calendar-count">12 MESES <span>·</span> {year}</div></header>
      <div className="mk-month-grid">{months.map((m,i)=><MonthCard key={m.mes} m={m} i={i} active={month===i} maxes={maxes} onPick={()=>pick(i)}/>)}</div>
     </section>
     <AnimatePresence mode="wait">{months[month]&&<motion.div key={months[month].mes} initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}} transition={{duration:.28}}><MonthDetails month={months[month]} index={month}/></motion.div>}</AnimatePresence>
     <div className="mk-coverage"><Info size={14}/> Esta visão usa a carteira cadastrada no aplicativo ({data.coverage.clientes} clientes e {data.coverage.boletos} parcelas). Clientes que estão somente no RD Station ainda não entram nesta previsão.</div>
     <Chart months={months} onPick={pick} active={month}/>
     <footer className="mk-footer"><div><ShieldCheck size={18}/><span>Fonte: sistema operacional Sra. Luck · leitura protegida</span></div><span>Atualizado: {new Date(data.geradoEm).toLocaleString("pt-BR")}</span></footer>
     {(data.coverage.regraDiferente>0||data.coverage.semRegra>0)&&<div className="mk-caveat" role="note">Atenção: {data.coverage.regraDiferente} contrato(s) com percentual personalizado e {data.coverage.semRegra} sem regra não entram na projeção de elegibilidade até validação do cálculo aplicável.</div>}
    </>}
  </div>
 </main>;
}
