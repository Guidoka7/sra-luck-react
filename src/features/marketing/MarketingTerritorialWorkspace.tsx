import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, BarChart3, CalendarDays, DatabaseZap, FileText, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { DEMO_CLIENTS } from "./marketing-demo-data";
import { demoMonthlyContracts, demoOrigins, rankingTerritorialCities, type TerritorialLayer, type TerritorialView } from "./marketing-territorial-intelligence";
import type { SalesChannel, SalesMapPoint } from "./marketing-sales-map-data";

const int = (n:number)=>n.toLocaleString("pt-BR");
const months = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
type Props = {
 layer:TerritorialLayer; demo:boolean; ready:boolean; year:number; channel:SalesChannel;
 uf:string|null; origin:string; points:SalesMapPoint[];
 onOrigin:(origin:string)=>void; onCity:(city:SalesMapPoint)=>void; onReport:()=>void;
};

/** A single analytical workspace replaces the row of repeated KPI cards.
 * Every datum has explicit provenance; unavailable providers never get mock values.
 */
export function MarketingTerritorialWorkspace({layer,demo,ready,year,channel,uf,origin,points,onOrigin,onCity,onReport}:Props){
 const reduce=useReducedMotion();
 const [tab,setTab]=useState<TerritorialView>("cidades");
 const [query,setQuery]=useState("");
 const [expanded,setExpanded]=useState(false);
 const ranked=useMemo(()=>rankingTerritorialCities(points,channel,uf),[points,channel,uf]);
 const origins=useMemo(()=>demo?demoOrigins(DEMO_CLIENTS,year,channel,uf):[],[demo,year,channel,uf]);
 const monthsData=useMemo(()=>demo?demoMonthlyContracts(DEMO_CLIENTS,year,channel,uf,origin):[],[demo,year,channel,uf,origin]);
 const filtered=ranked.filter(p=>[p.municipio,p.uf].join(" ").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").includes(query.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"")));
 const visible=expanded?filtered:filtered.slice(0,6);
 const total=ranked.reduce((sum,p)=>sum+p.contratos,0);
 const maxMonthly=Math.max(1,...monthsData);
 const maxOrigins=Math.max(1,...origins.map(o=>o.count));
 const available=layer==="contratos"&&ready;
 const description=layer==="leads"
  ?"A geografia dos leads depende da cidade informada no formulário e dos registros do CRM. Nenhuma localização será estimada por IP ou GPS."
  :"A comparação regional exige gastos geográficos realmente disponibilizados pelo Meta Ads Insights e atribuição conciliada com o CRM. Valores não serão estimados.";
 return <section className="mk-ti-workspace" aria-label="Análises de inteligência territorial">
   <div className="mk-ti-header">
     <div className="mk-ti-title"><span className="mk-geo-caption">ANÁLISE TERRITORIAL</span><h2>{layer==="contratos"?"Cidades, evolução e origem":layer==="leads"?"Demanda por localização":"Investimento e retorno regional"}</h2></div>
     {available&&<div className="mk-ti-metrics" aria-label="Resumo atual da seleção"><span><strong>{int(total)}</strong> contratos</span><i aria-hidden="true"/><span><strong>{int(ranked.length)}</strong> cidades com vendas</span>{uf&&<span className="mk-ti-context"><MapPin size={12}/>{uf}</span>}</div>}
   </div>
   {available?<><div className="mk-ti-toolbar">
      <div className="mk-ti-tabs" role="tablist" aria-label="Explorar análises da seleção">
        {([{value:"cidades",label:"Cidades",Icon:MapPin},{value:"evolucao",label:"Evolução",Icon:CalendarDays},{value:"origens",label:"Origens",Icon:SlidersHorizontal}] as const).map(item=><button key={item.value} role="tab" type="button" aria-selected={tab===item.value} onClick={()=>setTab(item.value)} className={tab===item.value?"active":""}><item.Icon size={15}/>{item.label}</button>)}
      </div>
      <span className="mk-ti-scope">{demo?"Dados fictícios para demonstração":"Somente contratos classificados"} · {year} · {channel}{origin&&" · "+origin}</span>
     </div>
     <AnimatePresence mode="wait" initial={false}><motion.div key={tab} role="tabpanel" className="mk-ti-tab-content" initial={reduce?false:{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0,y:-5}} transition={{duration:.19,ease:"easeOut"}}>
      {tab==="cidades"&&<div className="mk-ti-cities">
       <div className="mk-ti-row-head"><div><h3>Ranking de cidades</h3><p>Somente municípios com contratos no filtro selecionado.</p></div><label className="mk-ti-search"><Search size={15}/><input aria-label="Pesquisar cidades com vendas" type="search" placeholder="Pesquisar cidade" value={query} onChange={e=>{setQuery(e.target.value);setExpanded(false);}}/></label></div>
       {filtered.length?<><div className="mk-ti-list" aria-label="Cidades por número de contratos">
        {visible.map((p,i)=><button className="mk-ti-city" type="button" key={p.municipioId} onClick={()=>onCity(p)}>
         <span className="mk-ti-rank">{i+1}</span><span className="mk-ti-city-name"><b>{p.municipio}</b><small>{p.uf} · IBGE {p.municipioId}</small></span>
         <span className="mk-ti-city-bar" aria-hidden="true"><span style={{width:`${Math.max(5,p.contratos/Math.max(1,ranked[0]?.contratos||0)*100)}%`}}/></span>
         <span className="mk-ti-count"><b>{int(p.contratos)}</b> {p.contratos===1?"contrato":"contratos"}</span><ArrowUpRight size={14}/>
        </button>)}
       </div><div className="mk-ti-footer">
        <span>{int(filtered.length)} {filtered.length===1?"cidade encontrada":"cidades encontradas"}</span>
        {filtered.length>6&&<button type="button" onClick={()=>setExpanded(v=>!v)}>{expanded?"Mostrar menos":"Ver todas as cidades"}</button>}
        <button type="button" onClick={onReport}><FileText size={13}/> Relatório autorizado <ArrowUpRight size={12}/></button>
       </div></>:<p className="mk-ti-empty" role="status">Nenhuma cidade com vendas encontrada neste filtro.</p>}
      </div>}
      {tab==="evolucao"&&<div className="mk-ti-evolution">
       <div className="mk-ti-row-head"><div><h3>Contratos por mês de fechamento</h3><p>{demo?"Histórico fictício da base de demonstração.":"Requer datas de fechamento verificadas por contrato."}</p></div><span className="mk-ti-total">{demo?int(monthsData.reduce((a,b)=>a+b,0))+" contratos":"Dados não integrados"}</span></div>
       {demo?<div className="mk-ti-month-chart" role="img" aria-label={months.map((m,i)=>`${m}: ${monthsData[i]||0} contratos fictícios`).join("; ")}>{months.map((m,i)=><div key={m} className="mk-ti-month"><div className="mk-ti-month-track"><motion.div title={`${m}: ${monthsData[i]} contratos`} className="mk-ti-month-fill" initial={reduce?false:{height:0}} animate={{height:`${(monthsData[i]/maxMonthly)*100}%`}} transition={{duration:.28,delay:reduce?0:i*.014}}/></div><span>{m}</span></div>)}</div>:<p className="mk-ti-empty">A evolução mensal será exibida após validar as datas reais de fechamento. Não será usada a data de atualização do cadastro como substituta.</p>}
      </div>}
      {tab==="origens"&&<div className="mk-ti-origins">
       <div className="mk-ti-row-head"><div><h3>Origem dos contratos</h3><p>{demo?"Selecione uma fonte para filtrar o mapa, a lista e o relatório.":"Atribuição por fonte e campanha exige registros do CRM validados."}</p></div>{origin&&<button className="mk-ti-clear" type="button" onClick={()=>onOrigin("")}>Limpar origem</button>}</div>
       {demo&&origins.length?<div className="mk-ti-origin-list"><button type="button" onClick={()=>onOrigin("")} aria-pressed={!origin} className={!origin?"selected":""}><b>Todas as origens</b><span>{int(origins.reduce((sum,o)=>sum+o.count,0))}</span></button>{origins.map(o=><button key={o.name} type="button" onClick={()=>onOrigin(origin===o.name?"":o.name)} aria-pressed={origin===o.name} className={origin===o.name?"selected":""}><b>{o.name}</b><span className="mk-ti-origin-track" aria-hidden="true"><i style={{width:`${o.count/maxOrigins*100}%`}}/></span><span>{int(o.count)}</span></button>)}</div>:<p className="mk-ti-empty">{demo?"Nenhuma fonte identificada no recorte.":"Ainda não há atribuição validada de fonte/campanha disponível para este relatório."}</p>}
      </div>}
     </motion.div></AnimatePresence></>:
     <div className="mk-ti-unavailable" role="status"><span><DatabaseZap size={23}/></span><div><strong>{layer==="contratos"?"Integração dos contratos pendente":layer==="leads"?"Integração de leads pendente":"Integração Meta Ads pendente"}</strong><p>{layer==="contratos"?"O mapa permanece navegável, mas as contagens só serão exibidas após conferência dos contratos, municípios IBGE e datas de fechamento.":description}</p><small>Não há indicadores oficiais disponíveis para esta camada. Nenhum valor fictício foi incorporado à operação.</small></div></div>}
 </section>;
}
