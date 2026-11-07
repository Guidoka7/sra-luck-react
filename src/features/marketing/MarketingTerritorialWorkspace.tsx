import { marketingPeriodLabel } from "../../lib/marketingPeriod";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, BarChart3, CalendarDays, DatabaseZap, FileText, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { rankingTerritorialCities, type TerritorialLayer, type TerritorialView } from "./marketing-territorial-intelligence";
import type { SalesChannel, SalesMapPoint } from "./marketing-sales-map-data";

const int = (n:number)=>n.toLocaleString("pt-BR");
type Props = {
 layer:TerritorialLayer; ready:boolean; year:number|null; month?:number|null; channel:SalesChannel;
 uf:string|null; origin:string; points:SalesMapPoint[];
 onOrigin:(origin:string)=>void; onCity:(city:SalesMapPoint)=>void; onReport:()=>void;
};

/** A single analytical workspace replaces the row of repeated KPI cards.
 * Every datum has explicit provenance; unavailable providers never get mock values.
 */
export function MarketingTerritorialWorkspace({layer,ready,year,month=null,channel,uf,origin,points,onOrigin,onCity,onReport}:Props){
 const reduce=useReducedMotion();
 const [tab,setTab]=useState<TerritorialView>("cidades");
 const [query,setQuery]=useState("");
 const [expanded,setExpanded]=useState(false);
 const [serie,setSerie]=useState<{meses:{mes:number;total:number;online:number;presencial:number}[]}|null>(null);
 const [serieStatus,setSerieStatus]=useState<"loading"|"ready"|"error">("loading");
 useEffect(()=>{
  if(tab!=="evolucao"||!ready)return;
  const ctrl=new AbortController();
  setSerie(null);setSerieStatus("loading");
  const p=new URLSearchParams({ano:String(year),tipo:layer==="clientes"?"clientes":"contratos",canal:channel});
  if(uf)p.set("uf",uf);
  fetch("/api/admin/marketing/evolucao?"+p.toString(),{credentials:"same-origin",cache:"no-store",signal:ctrl.signal})
   .then(async r=>{if(!r.ok)throw Error("Consulta indisponível");return r.json();})
   .then((d:unknown)=>{
    const x=d as {meses?:{mes:number;total:number;online:number;presencial:number}[]};
    if(!Array.isArray(x?.meses)||x.meses.length!==12||x.meses.some(m=>!Number.isFinite(m.total)||!Number.isFinite(m.online)||!Number.isFinite(m.presencial)))throw Error("Série inválida");
    if(!ctrl.signal.aborted){setSerie({meses:x.meses});setSerieStatus("ready");}
   }).catch(()=>{if(!ctrl.signal.aborted)setSerieStatus("error");});
  return()=>ctrl.abort();
 },[tab,ready,year,layer,channel,uf]);

 const ranked=useMemo(()=>rankingTerritorialCities(points,channel,uf),[points,channel,uf]);
 const filtered=ranked.filter(p=>[p.municipio,p.uf].join(" ").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").includes(query.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"")));
 const visible=expanded?filtered:filtered.slice(0,6);
 const total=ranked.reduce((sum,p)=>sum+p.contratos,0);
 const clientes=layer==="clientes";
  const geographicLayer=clientes||layer==="contratos";
  const word=clientes?"clientes":"contratos";
  const available=geographicLayer&&ready;
 const description=layer==="leads"
  ?"A geografia dos leads depende da cidade informada no formulário e dos registros do CRM. Nenhuma localização será estimada por IP ou GPS."
  :"A comparação regional exige gastos geográficos realmente disponibilizados pelo Meta Ads Insights e atribuição conciliada com o CRM. Valores não serão estimados.";
 return <section className="mk-ti-workspace" aria-label="Análises de inteligência territorial">
   <div className="mk-ti-header">
     <div className="mk-ti-title"><span className="mk-geo-caption">ANÁLISE TERRITORIAL</span><h2>{geographicLayer?"Cidades, evolução e origem":layer==="leads"?"Demanda por localização":"Investimento e retorno regional"}</h2></div>
     {available&&<div className="mk-ti-metrics" aria-label="Resumo atual da seleção"><span><strong>{int(total)}</strong> {word}</span><i aria-hidden="true"/><span><strong>{int(ranked.length)}</strong> cidades mapeadas</span>{uf&&<span className="mk-ti-context"><MapPin size={12}/>{uf}</span>}</div>}
   </div>
   {available?<><div className="mk-ti-toolbar">
      <div className="mk-ti-tabs" role="tablist" aria-label="Explorar análises da seleção">
        {([{value:"cidades",label:"Cidades",Icon:MapPin},{value:"evolucao",label:"Evolução",Icon:CalendarDays},{value:"origens",label:"Origens",Icon:SlidersHorizontal}] as const).map(item=><button key={item.value} role="tab" type="button" aria-selected={tab===item.value} onClick={()=>setTab(item.value)} className={tab===item.value?"active":""}><item.Icon size={15}/>{item.label}</button>)}
      </div>
      <span className="mk-ti-scope">{clientes?"Clientes por data de fechamento":"Contratos CRM por período de venda"} · {marketingPeriodLabel(year,month)} · {channel}{origin&&" · "+origin}</span>
     </div>
     <AnimatePresence mode="wait" initial={false}><motion.div key={tab} role="tabpanel" className="mk-ti-tab-content" initial={reduce?false:{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0,y:-5}} transition={{duration:.19,ease:"easeOut"}}>
      {tab==="cidades"&&<div className="mk-ti-cities">
       <div className="mk-ti-row-head"><div><h3>Ranking de cidades</h3><p>Somente municípios com {word} no filtro selecionado.</p></div><label className="mk-ti-search"><Search size={15}/><input aria-label="Pesquisar cidades com vendas" type="search" placeholder="Pesquisar cidade" value={query} onChange={e=>{setQuery(e.target.value);setExpanded(false);}}/></label></div>
       {filtered.length?<><div className="mk-ti-list" aria-label="Cidades por número de cadastros ou contratos">
        {visible.map((p,i)=><button className="mk-ti-city" type="button" key={p.municipioId} onClick={()=>onCity(p)}>
         <span className="mk-ti-rank">{i+1}</span><span className="mk-ti-city-name"><b>{p.municipio}</b><small>{p.uf} · IBGE {p.municipioId}</small></span>
         <span className="mk-ti-city-bar" aria-hidden="true"><span style={{width:`${Math.max(5,p.contratos/Math.max(1,ranked[0]?.contratos||0)*100)}%`}}/></span>
         <span className="mk-ti-count"><b>{int(p.contratos)}</b> {p.contratos===1?clientes?"cliente":"contrato":word}</span><ArrowUpRight size={14}/>
        </button>)}
       </div><div className="mk-ti-footer">
        <span>{int(filtered.length)} {filtered.length===1?"cidade encontrada":"cidades encontradas"}</span>
        {filtered.length>6&&<button type="button" onClick={()=>setExpanded(v=>!v)}>{expanded?"Mostrar menos":"Ver todas as cidades"}</button>}
        <button type="button" onClick={onReport}><FileText size={13}/> Relatório autorizado <ArrowUpRight size={12}/></button>
       </div></>:<p className="mk-ti-empty" role="status">Nenhuma cidade com {word} encontrada neste filtro.</p>}
      </div>}
      {tab==="evolucao"&&<div className="mk-ti-evolution">
       <div className="mk-ti-row-head"><div><h3>Evolução por mês de fechamento</h3><p>Clientes distintas, por data de fechamento · {year} · {channel}{uf?" · "+uf:""}</p></div><span className="mk-ti-total">{serieStatus==="ready"?int((serie?.meses??[]).filter(m=>month===null||month===m.mes).reduce((n,m)=>n+m.total,0))+" no período":"Dados oficiais"}</span></div>
       {serieStatus==="loading"?<p className="mk-ti-empty" role="status">Consultando fechamentos reais…</p>:serieStatus==="error"?<p className="mk-ti-empty" role="alert">Falha na consulta. Nenhum dado foi estimado.</p>:<div className="mk-ti-list" aria-label="Fechamentos por mês">
        {(serie?.meses??[]).filter(m=>month===null||m.mes===month).map(m=><div className="mk-ti-city" key={m.mes}>
         <span className="mk-ti-rank">{String(m.mes).padStart(2,"0")}</span>
         <span className="mk-ti-city-name"><b>{new Date(year,m.mes-1,1).toLocaleDateString("pt-BR",{month:"long"})}</b><small>Online {int(m.online)} · Presencial {int(m.presencial)}</small></span>
         <span className="mk-ti-city-bar" aria-hidden="true"><span style={{width:(m.total?Math.max(5,m.total/Math.max(1,...(serie?.meses??[]).map(x=>x.total))*100):0)+"%"}}/></span>
         <span className="mk-ti-count"><b>{int(m.total)}</b> clientes</span>
        </div>)}
       </div>}
       <p className="mk-ti-empty">Contagem por data de fechamento, nunca por data de atualização. Negócio ganho no RD não comprova assinatura.</p>
      </div>}
      {tab==="origens"&&<div className="mk-ti-origins">
       <div className="mk-ti-row-head"><div><h3>{clientes?"Origem das clientes":"Origem dos contratos"}</h3><p>Atribuição por fonte e campanha exige registros do CRM validados.</p></div>{origin&&<button className="mk-ti-clear" type="button" onClick={()=>onOrigin("")}>Limpar origem</button>}</div>
       <p className="mk-ti-empty">Ainda não há atribuição validada de fonte/campanha disponível para este relatório.</p>
      </div>}
     </motion.div></AnimatePresence></>:
     <div className="mk-ti-unavailable" role="status"><span><DatabaseZap size={23}/></span><div><strong>{geographicLayer?clientes?"Sem clientes territoriais classificadas":"Integração dos contratos pendente":layer==="leads"?"Integração de leads pendente":"Integração Meta Ads pendente"}</strong><p>{geographicLayer?clientes?"Não há clientes com modalidade e localização confirmadas neste período.":"O mapa permanece navegável, mas as contagens só serão exibidas após conferência dos contratos, municípios IBGE e datas de fechamento.":description}</p><small>Não há indicadores oficiais disponíveis para esta camada. Nenhum valor fictício foi incorporado à operação.</small></div></div>}
 </section>;
}
