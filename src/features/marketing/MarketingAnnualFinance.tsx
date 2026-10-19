import { useId, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import type { MarketingMonth } from "../../../worker/marketing-annual";
import { annualFinance, FINANCE_SERIES, type FinanceSeries } from "./marketing-annual-finance";

const SHORT=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const currency=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const money=(n:number)=>currency.format(n);

export function MarketingAnnualFinance({months,year,onOpenMonth}:{months:MarketingMonth[];year:number;onOpenMonth:(index:number)=>void}){
 const reduce=useReducedMotion();
 const id=useId().replaceAll(":","");
 const [selected,setSelected]=useState<number|null>(null);
 const [visible,setVisible]=useState<FinanceSeries[]>(["forecast","received","releases"]);
 const model=useMemo(()=>annualFinance(months),[months]);
 const current=selected===null?model.total:model.months[selected];
 const max=Math.max(1,...model.months.flatMap(m=>visible.map(key=>m[key])));
 const toggle=(key:FinanceSeries)=>setVisible(v=>v.includes(key)?v.length===1?v:v.filter(x=>x!==key):[...v,key]);
 return <section className="mk-annual-finance" aria-labelledby={id+"-heading"}>
  <header className="mk-af-head"><div><span className="mk-kicker">COMPARATIVO FINANCEIRO</span><h2 id={id+"-heading"}>Entradas × liberações</h2></div><ChartNoAxesCombined size={20} aria-hidden="true"/></header>
  <div className="mk-af-period"><span>{selected===null?"Ano completo · "+year:SHORT[selected]+" / "+year}</span>{selected!==null&&<button type="button" onClick={()=>setSelected(null)}>Ver ano completo</button>}</div>
  <div className="mk-af-figures" aria-live="polite" aria-atomic="true">
   {FINANCE_SERIES.map(s=><div key={s.key} className={"mk-af-figure mk-af-"+s.key}><span><i/>{s.label}</span><motion.strong key={year+"-"+selected+"-"+s.key} initial={reduce?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:.3}}>{money(current[s.key])}</motion.strong></div>)}
  </div>
  <div className="mk-af-legend" role="group" aria-label="Séries do gráfico; mantenha pelo menos uma visível">
   {FINANCE_SERIES.map(s=><button type="button" key={s.key} className={"mk-af-"+s.key} aria-pressed={visible.includes(s.key)} onClick={()=>toggle(s.key)}><i/>{s.label}</button>)}
  </div>
  <div className="mk-af-scale"><span>Valores em reais</span><span>Máx. {money(max===1&&!model.hasValues?0:max)}</span></div>
  <div className="mk-af-chart" role="group" aria-label={"Comparação mensal de previstos, recebidos e liberações em "+year}>
   {model.months.map((m,i)=><button type="button" key={m.month} className={"mk-af-month"+(selected===i?" is-selected":"")} aria-pressed={selected===i} aria-label={SHORT[i]+": previstos "+money(m.forecast)+", recebidos "+money(m.received)+", liberações "+money(m.releases)+". Selecionar mês."} onClick={()=>setSelected(i)} title={SHORT[i]+" · Previstos: "+money(m.forecast)+" · Recebidos: "+money(m.received)+" · Liberações: "+money(m.releases)}>
    <span className="mk-af-bars">{FINANCE_SERIES.filter(s=>visible.includes(s.key)).map((s,j)=><span key={s.key} className={"mk-af-track mk-af-"+s.key}><motion.span className="mk-af-bar" initial={reduce?false:{height:0}} animate={{height:100*m[s.key]/max+"%"}} transition={reduce?{duration:0}:{duration:.7,delay:i*.025+j*.045,ease:[.22,.75,.2,1]}}/></span>)}</span><span className="mk-af-month-name">{SHORT[i]}</span>
   </button>)}
  </div>
  {!model.hasValues&&<p className="mk-af-empty">Sem valores financeiros registrados neste ano.</p>}
  <div className="mk-af-context"><span><b>{current.eligible}</b> elegíveis</span><span><b>{current.surgeries}</b> cirurgias</span><span><b>{money(current.overdue)}</b> vencidos</span></div>
  {selected!==null&&<button type="button" className="mk-af-open" onClick={()=>onOpenMonth(selected)}>Consultar {SHORT[selected]} em detalhes <ArrowUpRight size={15}/></button>}
  <p className="mk-af-note">Previstos: parcelas a vencer. Recebidos: data do pagamento. Liberações: cartas de cirurgias agendadas, pagas e pendentes; não representam repasses liquidados.</p>
  {current.missingCredits>0&&<p className="mk-af-note">{current.missingCredits} cirurgia(s) sem valor de carta confirmado não entram no valor de liberações.</p>}
 </section>;
}
