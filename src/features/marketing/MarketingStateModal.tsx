import { marketingPeriodLabel } from "../../lib/marketingPeriod";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, CircleHelp, Search, Sparkles, X } from "lucide-react";
import { MarketingLocalityMap } from "./MarketingLocalityMap";
import { cidadesOrdenadas, type CityWithSales } from "./marketing-state-city-data";
import { resumoMapa, type SalesChannel, type SalesMapPoint, type SalesUnlocatedState } from "./marketing-sales-map-data";

type Props={
 uf:string; estado:string; ano:number|null; mes?:number|null; canal:SalesChannel; pontos:SalesMapPoint[]; clientes?:boolean;
 semCidade?:SalesUnlocatedState; pronto:boolean; onClose:()=>void; onSelectCity:(city:CityWithSales)=>void; onOpenReport:()=>void;
 selectedId:string|null;
};
const format=(n:number)=>n.toLocaleString("pt-BR");
function makeText(channel:SalesChannel) {
 return channel==="online"?"online":channel==="presencial"?"presencial":"online e presencial";
}
export function MarketingStateModal({uf,estado,ano,mes=null,canal,pontos,semCidade,pronto,clientes=false,onClose,onSelectCity,onOpenReport,selectedId}:Props){
 const reduce=useReducedMotion(), modal=useRef<HTMLDivElement>(null), lastFocus=useRef<HTMLElement|null>(null), closeRef=useRef(onClose);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 const [query,setQuery]=useState("");
 const {comVendas}=useMemo(()=>cidadesOrdenadas(uf,pontos,canal),[uf,pontos,canal]);
 const stats=useMemo(()=>resumoMapa(pontos,canal,uf,semCidade?[semCidade]:[]),[pontos,canal,uf,semCidade]);
 const selected=comVendas.find(c=>c.municipioId===selectedId);
 const key=query.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
 const matches=(r:CityWithSales)=>r.nome.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").includes(key);
 const leading=comVendas.filter(matches);
 useEffect(()=>{
  lastFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const releaseScroll = lockBodyScroll();
  modal.current?.focus();
  function onKey(e:KeyboardEvent){
   if(e.key==="Escape"){e.preventDefault();closeRef.current();}
   if(e.key!=="Tab"||!modal.current)return;
   const focusable=Array.from(modal.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]')).filter(el=>el.getClientRects().length);
   if(!focusable.length){e.preventDefault();modal.current.focus();return;}
   const first=focusable[0],last=focusable[focusable.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
  document.addEventListener("keydown",onKey);
  return()=>{releaseScroll();document.removeEventListener("keydown",onKey);lastFocus.current?.focus();};
 },[uf]);
 function item(r:CityWithSales){
  const volume=pronto?format(r.volume):"—";
  return <button key={r.municipioId} type="button"
   className={`mk-state-city-item ${r.temVendas?"sold":""} ${selectedId===r.municipioId?"selected":""}`}
   aria-pressed={selectedId===r.municipioId} onClick={()=>onSelectCity(r)}>
   <span className="mk-state-city-symbol">{comVendas.indexOf(r)+1}</span>
   <span className="mk-state-city-name">{r.nome}<small>{r.municipioId.startsWith("DF-LOCAL-")?"Região administrativa · DF":r.uf==="DF"?"Região não informada · DF":r.uf}</small></span>
   <span className="mk-state-city-value">{volume}<small>{pronto?clientes?"clientes":"contratos":"dados pendentes"}</small></span>
   <ArrowUpRight size={14} className="mk-state-city-arrow"/>
  </button>;
 }
 return <motion.div className="mk-state-backdrop" initial={reduce?false:{opacity:0}} animate={{opacity:1}} exit={reduce?undefined:{opacity:0}}
  onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <motion.div key={uf} ref={modal} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="mk-state-name"
   className="mk-state-dialog" initial={reduce?false:{opacity:0,x:22,scale:.985}} animate={{opacity:1,x:0,scale:1}}
   exit={reduce?undefined:{opacity:0,x:12}} transition={{duration:.32,ease:[.22,.7,.2,1]}}>
   <div className="mk-state-head">
    <div><span className="mk-geo-caption"><Sparkles size={12}/> EXPLORAÇÃO TERRITORIAL · {uf}</span>
     <h2 id="mk-state-name">{estado}</h2><p>{clientes?"Clientes com fechamento":"Contratos fechados"} em {marketingPeriodLabel(ano,mes)} · modalidade {makeText(canal)}</p></div>
    <button type="button" className="mk-state-close" onClick={onClose} aria-label="Fechar resumo do estado"><X size={18}/></button>
   </div>
   <div className="mk-state-kpis" aria-label="Indicadores do estado">
    <div><small>{clientes?"CLIENTES MAPEADAS":"VENDAS MAPEADAS"}</small><strong>{pronto?format(stats.filtradas):"—"}</strong><span>No período selecionado</span></div>
    <div><small>ONLINE</small><strong>{pronto?format(stats.online):"—"}</strong><span>{clientes?"Agendamento online":"Contratos digitais"}</span></div>
    <div><small>PRESENCIAL</small><strong>{pronto?format(stats.presencial):"—"}</strong><span>Na unidade</span></div>
   </div>
   {semCidade&&(canal==="ambos"?semCidade.online+semCidade.presencial:semCidade[canal])>0&&<p className="mk-locality-missing">{format(canal==="ambos"?semCidade.online+semCidade.presencial:semCidade[canal])} {clientes?"clientes":"contratos"} com UF confirmada, mas sem localidade reconhecida. Não atribuídos a uma cidade.</p>}
   <div className="mk-state-city-heading"><div><h3>Localidades com {clientes?"clientes":"vendas"}</h3><span>{pronto?`${format(comVendas.length)} localidades com ${clientes?"clientes":"contratos"} no filtro`:"Contagens ainda não integradas"}</span></div>
    <button type="button" onClick={onOpenReport} className="mk-state-report-link">Relatório de clientes <ArrowUpRight size={13}/></button></div>
   <label className="mk-state-search"><Search size={16}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Pesquisar localidades de ${uf}`} aria-label={`Pesquisar localidades de ${estado}`}/>{query&&<button type="button" onClick={()=>setQuery("")} aria-label="Limpar busca"><X size={13}/></button>}</label>
   <div className="mk-state-list-scroll">
    <MarketingLocalityMap uf={uf} rows={comVendas} points={pontos} selectedId={selectedId} onSelect={onSelectCity}/>
    <div className="mk-state-list-group"><div className="mk-state-group-title"><span className="mk-state-group-dot"/><strong>Localidades com {clientes?"clientes":"vendas"}</strong><small>{pronto?leading.length:"—"}</small></div>
     {leading.length?leading.map(item):<div className="mk-state-list-empty">{pronto?`Nenhum município com ${clientes?"clientes":"vendas"} nesta seleção.`:"Aguardando dados classificados por município."}</div>}</div>
   </div>
   <AnimatePresence>{selected&&<motion.div key={selected.municipioId} className="mk-state-city-detail" initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0}}>
    <div><span>RESUMO DA LOCALIDADE</span><strong>{selected.nome} · {uf}</strong></div>
    <div className="mk-state-city-detail-totals"><span><b>{pronto?format(selected.online):"—"}</b> online</span><span><b>{pronto?format(selected.presencial):"—"}</b> presencial</span></div>
   </motion.div>}</AnimatePresence>
   <div className="mk-state-footnote"><CircleHelp size={14}/><span>{pronto?(clientes?"Somente cidades com cadastros válidos no período são exibidas.":"Somente cidades com contratos CRM no período são exibidas."):"Sem integração validada, não é possível concluir que um município teve zero vendas."}</span><button type="button" onClick={onClose}><ArrowLeft size={13}/> Voltar ao mapa</button></div>
  </motion.div>
 </motion.div>;
}
