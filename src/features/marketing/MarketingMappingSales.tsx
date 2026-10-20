import { MARKETING_MONTHS, marketingPeriodLabel } from "../../lib/marketingPeriod";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { Portal } from "../../components/ui/Portal";
import { useEffect, useMemo, useState, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, CircleHelp, Crosshair, DatabaseZap, FileText, ChevronLeft, ChevronRight, Globe2, Layers3, MapPin, MousePointer2, RefreshCw, RotateCcw, ShieldCheck, X, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import { MarketingSectionNav } from "./MarketingSectionNav";
import { MarketingStateModal } from "./MarketingStateModal";
import { MarketingClientsReport } from "./MarketingClientsReport";
import { MarketingTerritorialWorkspace } from "./MarketingTerritorialWorkspace";
import type { TerritorialLayer } from "./marketing-territorial-intelligence";
import type { CityWithSales } from "./marketing-state-city-data";
import { hojeSaoPaulo } from "../../lib/dataCivil";
import rawStates from "./brazil-states.geojson?raw";
import { EMPTY_SALES_MAP, adaptarMapaGeograficoReal, resumoMapa, vendasNoCanal, type SalesChannel, type SalesMapPoint, type SalesMapResponse } from "./marketing-sales-map-data";
import { corDoEstado, mapaCalorPorEstado, cidadesComMovimento } from "./marketing-state-heat";
import "./marketing-experience.css";
import "./marketing-mapping-sales.css";
import "./marketing-territorial-intelligence.css";
import "./marketing-theme.css";
import "./marketing-map-controls.css";

type StateGeometry = { type:"Polygon"|"MultiPolygon"; coordinates:number[][][]|number[][][][] };
type StateFeature = { type:"Feature"; properties:{nome:string;sigla:string;cd_geocuf:string}; geometry: StateGeometry };
const states=(JSON.parse(rawStates) as {features:StateFeature[]}).features;
const UF_CENTER: Record<string,[number,number]> = {
 AC:[-70.3,-9.5],AL:[-36.64,-9.82],AM:[-64.2,-4.2],AP:[-51.7,1.05],BA:[-41.8,-12.7],
 CE:[-39.4,-5.36],DF:[-47.9,-15.7],ES:[-40.8,-19.45],GO:[-49.35,-16.0],MA:[-45.4,-5.3],
 MG:[-44.4,-18.52],MS:[-54.6,-20.9],MT:[-56.4,-12.75],PA:[-52.8,-3.65],PB:[-36.9,-7.13],
 PE:[-38.9,-8.42],PI:[-42.6,-7.4],PR:[-51.2,-24.6],RJ:[-42.35,-22.6],RN:[-36.15,-5.63],
 RO:[-63.1,-10.8],RR:[-61.35,2.04],RS:[-53.15,-29.7],SC:[-50.45,-27.14],SE:[-37.33,-10.55],
 SP:[-48.45,-22.52],TO:[-48.4,-10.16],
};
const project=(lon:number,lat:number):[number,number]=>[45+(lon+74)*14.45,29+(5.35-lat)*14.45];
function shape(f:StateFeature){
 const polygons=f.geometry.type==="Polygon"?[f.geometry.coordinates as number[][][]]:f.geometry.coordinates as number[][][][];
 return polygons.map(poly=>poly.map(ring=>ring.map(([lon,lat],i)=>{const [x,y]=project(lon,lat);return `${i?"L":"M"}${x.toFixed(1)},${y.toFixed(1)}`;}).join("")+"Z").join("")).join("");
}
const geometry=states.map(f=>({...f,path:shape(f)}));
const cn=(v:number)=>v.toLocaleString("pt-BR");
const CHANNELS:{value:SalesChannel;label:string}[]=[{value:"ambos",label:"Ambos"},{value:"online",label:"Online"},{value:"presencial",label:"Presencial"}];
function pieSlice(from:number,to:number,centre=113,radius=83) {
 if(to-from>=.999999)return `M ${centre} ${centre-radius} A ${radius} ${radius} 0 1 1 ${centre} ${centre+radius} A ${radius} ${radius} 0 1 1 ${centre} ${centre-radius} Z`;
 const p=(t:number)=>{const a=t*2*Math.PI-Math.PI/2;return [centre+radius*Math.cos(a),centre+radius*Math.sin(a)]};
 const a=p(from),b=p(to);
 return `M ${centre} ${centre} L ${a[0]} ${a[1]} A ${radius} ${radius} 0 ${to-from>.5?1:0} 1 ${b[0]} ${b[1]} Z`;
}
function PiePanel({data,channel,onChannel,selectedUf,ready,reduce,clientes}:{data:SalesMapResponse;channel:SalesChannel;onChannel:(channel:SalesChannel)=>void;selectedUf:string|null;ready:boolean;reduce:boolean|null;clientes:boolean}) {
 const stats=resumoMapa(data.pontos,"ambos",selectedUf,data.semCidadePorUf);
 const all=stats.online+stats.presencial;
 const percentageOnline=all?stats.online/all:0;
 const onlinePct=all?Math.round(100*percentageOnline):null;
 const presencialPct=all?100-onlinePct!:null;
 return <section className="mk-geo-channel-card" aria-label="Comparação de clientes e contratos online e presencial">
  <div className="mk-geo-panel-heading"><span className="mk-geo-caption">CANAIS DE CONTRATAÇÃO</span><span className="mk-geo-panel-symbol"><Layers3 size={17}/></span></div>
  <h2>Online <em>vs.</em> Presencial</h2>
  <p className="mk-geo-panel-description">Distribuição de {clientes?"clientes cadastradas":"contratos"} {selectedUf?`em ${selectedUf}`:"no Brasil"}</p>
  <div className="mk-geo-pie-wrap">
   <svg viewBox="0 0 226 226" role="img" aria-label={all?`Online ${onlinePct} por cento, presencial ${presencialPct} por cento`:"Sem percentuais de vendas disponíveis"} className="mk-geo-pie">
    <defs><linearGradient id="mk-pie-online" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#a96784"/><stop offset="1" stopColor="#d6a4b5"/></linearGradient><linearGradient id="mk-pie-presencial" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ffb299"/><stop offset="1" stopColor="#ef816f"/></linearGradient></defs>
    <circle cx="113" cy="113" r="84" stroke="#eadedc" strokeWidth="2" fill="#f9fafc" strokeDasharray={all?undefined:"3 6"}/>
    {all>0&&<g className="mk-geo-pie-slices">
      {stats.online>0&&<motion.path d={pieSlice(0,percentageOnline)} fill="url(#mk-pie-online)" stroke="#fff" strokeWidth={2.2} role="button" tabIndex={0} aria-label={`Filtrar online: ${stats.online} ${clientes?"clientes":"contratos"}`} onClick={()=>onChannel("online")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onChannel("online");}}} initial={reduce?false:{opacity:0}} animate={{opacity:channel==="presencial"?.43:1}} transition={{duration:.5}} />}
      {stats.presencial>0&&<motion.path d={pieSlice(percentageOnline,1)} fill="url(#mk-pie-presencial)" stroke="#fff" strokeWidth={2.2} role="button" tabIndex={0} aria-label={`Filtrar presencial: ${stats.presencial} ${clientes?"clientes":"contratos"}`} onClick={()=>onChannel("presencial")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onChannel("presencial");}}} initial={reduce?false:{opacity:0}} animate={{opacity:channel==="online"?.43:1}} transition={{duration:.5}} />}
    </g>}
    <circle cx="113" cy="113" r="46" fill="#fff" stroke="#f4f3f7" strokeWidth={1.2} />
    <text x="113" y="109" textAnchor="middle" className="mk-geo-pie-total">{all?cn(all):"—"}</text>
    <text x="113" y="127" textAnchor="middle" className="mk-geo-pie-sub">{all?clientes?"CLIENTES":"CONTRATOS":"SEM DADOS"}</text>
   </svg>
  </div>
  <div className="mk-geo-channel-legend" aria-label="Filtrar por canal">
   <button className={`mk-geo-legend-row ${channel==="online"?"is-on":""}`} type="button" onClick={()=>onChannel(channel==="online"?"ambos":"online")} aria-pressed={channel==="online"}>
    <span className="mk-geo-legend-dot online"/><span><b>Online</b><small>{clientes?"Agendamento online":"Contratos digitais"}</small></span><strong>{ready?cn(stats.online):"—"}</strong><em>{onlinePct===null?"—":onlinePct+"%"}</em>
   </button>
   <button className={`mk-geo-legend-row ${channel==="presencial"?"is-on":""}`} type="button" onClick={()=>onChannel(channel==="presencial"?"ambos":"presencial")} aria-pressed={channel==="presencial"}>
    <span className="mk-geo-legend-dot presencial"/><span><b>Presencial</b><small>{clientes?"Agendamento presencial":"Atendimento na unidade"}</small></span><strong>{ready?cn(stats.presencial):"—"}</strong><em>{presencialPct===null?"—":presencialPct+"%"}</em>
   </button>
  </div>
  <div className="mk-geo-pie-footer"><span className="mk-geo-signal"/>{ready?clientes?"Clientes com fechamento com origem validada":"Dados sincronizados de contratos classificados":clientes?"Aguardando localização de clientes":"Aguardando classificação dos contratos"}</div>
 </section>;
}
export default function MarketingMappingSales(){
 const reduce=useReducedMotion();const [channel,setChannel]=useState<SalesChannel>("ambos");const [uf,setUf]=useState<string|null>(null);
 const [layer]=useState<TerritorialLayer>("clientes");const [origin,setOrigin]=useState("");
 const [focus,setFocus]=useState(false);
 const [zoom,setZoom]=useState(1);
 const [pan,setPan]=useState({x:0,y:0});
 const panRef=useRef<{x:number;y:number;startX:number;startY:number}|null>(null);
 function changeZoom(direction:number){setZoom(v=>{const next=Math.min(3,Math.max(1,Math.round((v+direction)*100)/100));if(next===1)setPan({x:0,y:0});return next;});}
 function toggleFocus(){setFocus(v=>{if(v){setZoom(1);setPan({x:0,y:0});}return !v;});}
 const presentYear=Number(hojeSaoPaulo().slice(0,4));const [year,setYear]=useState<number|null>(presentYear);const [month,setMonth]=useState<number|null>(null);const [modalUf,setModalUf]=useState<string|null>(null);
 const [city,setCity]=useState<{municipioId:string;nome:string;uf:string}|null>(null);const [hovered,setHovered]=useState<string|null>(null);
 const [report,setReport]=useState(false);
 const [data,setData]=useState<SalesMapResponse>(EMPTY_SALES_MAP);const [state,setState]=useState<"loading"|"loaded"|"error">("loading");const [error,setError]=useState("");
 const [rev,setRev]=useState(0);
 useEffect(()=>{
  const atualizar=()=>setRev(n=>n+1);
  window.addEventListener("sra-luck:localizacao-atualizada",atualizar);
  const aoVoltar=()=>{if(document.visibilityState==="visible")atualizar();};
  document.addEventListener("visibilitychange",aoVoltar);
  const intervalo=window.setInterval(()=>{if(document.visibilityState==="visible")atualizar();},60000);
  return()=>{window.removeEventListener("sra-luck:localizacao-atualizada",atualizar);document.removeEventListener("visibilitychange",aoVoltar);window.clearInterval(intervalo);};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();setState("loading");setError("");setData({...EMPTY_SALES_MAP,ano:year});
  fetch("/api/admin/marketing/vendas-mapa?ano="+(year??"todos")+(month===null?"":"&mes="+month)+"&tipo="+(layer==="clientes"?"clientes":"contratos"),{credentials:"same-origin",cache:"no-store",signal:controller.signal})
  .then(async response=>{const result:unknown=await response.json();if(!response.ok)throw new Error(typeof result==="object"&&result&&"erro" in result?String(result.erro):"Não foi possível carregar o mapa.");if(month!==null&&(!result||typeof result!=="object"||!("mes" in result)||result.mes!==month))throw new Error("A fonte não confirmou o mês selecionado.");const normalized=adaptarMapaGeograficoReal(result,year);if(!normalized)throw new Error("A fonte geográfica ainda não fornece dados validados para o painel.");return normalized;})
  .then(result=>{if(!controller.signal.aborted){setData(result);setState("loaded");}})
  .catch(e=>{if(!controller.signal.aborted&&e?.name!=="AbortError"){setState("error");setError(e instanceof Error?e.message:"Falha ao consultar os indicadores.");}});
  return()=>controller.abort();
 },[rev,year,month,layer]);
 useEffect(()=>{if(!report)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setReport(false)};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[report]);
 const ready=data.status==="pronto"&&state==="loaded";
 useEffect(()=>focus?lockBodyScroll():undefined,[focus]);
 useEffect(()=>{
  if(!focus)return;
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!modalUf&&!report)setFocus(false);};
  window.addEventListener("keydown",key);
  return()=>window.removeEventListener("keydown",key);
 },[focus,modalUf,report]);
 const clientesLayer=layer==="clientes";
  const geographicLayer=clientesLayer||layer==="contratos";
  const registrosNome=clientesLayer?"clientes":"contratos";
  const filteredPoints=data.pontos;
 const filteredData=useMemo(()=>({...data,pontos:filteredPoints}),[data,filteredPoints]);
 // Pico nacional constante quando apenas uma UF é selecionada, mas respeitando ano, modalidade e origem.
 const semCidade=useMemo(()=>(data.semCidadePorUf??[]),[data.semCidadePorUf]);
 const intensidade=useMemo(()=>mapaCalorPorEstado(filteredPoints,channel,semCidade),[filteredPoints,channel,semCidade]);
 const cidadesNoMapa=useMemo(()=>geographicLayer&&ready?cidadesComMovimento(filteredPoints,channel):[],[layer,ready,filteredPoints,channel]);
 // Evita centenas de animações/elementos SVG sobrepostos em bases territoriais grandes.
 // Todos os municípios seguem disponíveis no modal e ranking.
 const sales=useMemo(()=>geographicLayer?filteredPoints.filter(p=>(!uf||p.uf===uf)&&vendasNoCanal(p,channel)>0):[],[filteredPoints,uf,channel,layer]);
 const stats=useMemo(()=>resumoMapa(filteredPoints,channel,uf,semCidade),[filteredPoints,channel,uf,semCidade]);
 const stateName=uf?geometry.find(f=>f.properties.sigla===uf)?.properties.nome:undefined;
 const hoveredName=hovered?geometry.find(f=>f.properties.sigla===hovered)?.properties.nome:null;
 const isSelectedCity=city&&sales.some(p=>p.municipioId===city.municipioId);
 const selectedPeriod=marketingPeriodLabel(year,month);
 function changeMonth(next:number|null){setMonth(next);setUf(null);setCity(null);setModalUf(null);setReport(false);}
 function chooseUf(code:string){setUf(code);setCity(null);setModalUf(geographicLayer?code:null);}
 function chooseChannel(next:SalesChannel){setChannel(next);setCity(null);}
 function changeYear(next:number|null){if(next!==null&&(next<2020||next>presentYear))return;setYear(next);if(next===null)setMonth(null);setReport(false);setUf(null);setCity(null);setModalUf(null);}
 const selectCity=(point:Pick<SalesMapPoint,"municipioId"|"municipio"|"uf">)=>{setCity({municipioId:point.municipioId,nome:point.municipio,uf:point.uf});setUf(point.uf);setModalUf(point.uf);};
 const selectMunicipality=(next:CityWithSales)=>{setCity({municipioId:next.municipioId,nome:next.nome,uf:next.uf});setUf(next.uf);};
 const closeState=()=>setModalUf(null);
 function openReport(){setModalUf(null);setReport(true);}
 return <main className={`mk mk-v2 mk-geo-page ${focus?"mk-geo-focus-active":""}`}><div className="mk-shell">
   <MarketingSectionNav active="vendas" onRefresh={()=>setRev(n=>n+1)} refreshing={state==="loading"}/>
   <motion.header className="mk-geo-head" initial={reduce?false:{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:.5}}>
      <div><span className="mk-kicker"><Globe2 size={13}/> INTELIGÊNCIA GEOGRÁFICA · BRASIL</span><h1>Onde as clientes <span>estão.</span></h1><p>Explore a origem das clientes e dos contratos por município, com contagens separadas e verificáveis.</p></div>
      <div className="mk-geo-head-actions">
      <button type="button" className="mk-geo-report-link" onClick={()=>setReport(true)}><FileText size={14}/> Relatório de clientes <ArrowUpRight size={13}/></button></div>
   </motion.header>
   <section className="mk-map-controls" aria-label="Filtros do mapeamento">
    <div className="mk-map-controls-heading">
     <div><strong>Filtros do mapeamento</strong><span>Clientes · fechamento do contrato</span></div>
     <span role="status" className={`mk-map-sync ${geographicLayer&&ready?"is-ready":""}`}><i aria-hidden="true"/>{state==="loading"?"Atualizando…":state==="error"?"Consulta indisponível":ready?"Dados disponíveis":"Integração pendente"}</span>
    </div>
    <div className="mk-map-controls-grid">
     <label className="mk-map-control" htmlFor="map-state"><span>Estado</span>
      <select id="map-state" aria-label="Explorar cidades e regiões por estado" value={uf??""} onChange={e=>{if(e.target.value)chooseUf(e.target.value);else {setUf(null);setCity(null);setModalUf(null);}}}>
       <option value="">Todo o Brasil</option>{[...geometry].sort((a,b)=>a.properties.nome.localeCompare(b.properties.nome,"pt-BR")).map(f=><option key={f.properties.sigla} value={f.properties.sigla}>{f.properties.nome} · {f.properties.sigla}</option>)}
      </select>
     </label>
     <fieldset className="mk-map-control mk-map-channel"><legend>Modalidade</legend>
      <div>{CHANNELS.map(opt=><button key={opt.value} type="button" disabled={!geographicLayer} aria-pressed={channel===opt.value} onClick={()=>chooseChannel(opt.value)}>{opt.value==="ambos"?"Todas":opt.label}</button>)}</div>
     </fieldset>
     <div className="mk-map-control"><label htmlFor="map-year">Ano</label>
      <div className="mk-map-year-input">
       <button type="button" onClick={()=>{if(year!==null)changeYear(year-1);}} disabled={year===null||year<=2020} aria-label="Ano anterior"><ChevronLeft size={15}/></button>
       <select id="map-year" aria-label="Ano do período mapeado" value={year??"todos"} onChange={e=>changeYear(e.target.value==="todos"?null:Number(e.target.value))}><option value="todos">Todos os anos</option>{Array.from({length:presentYear-2019},(_,i)=>presentYear-i).map(y=><option key={y} value={y}>{y}</option>)}</select>
       <button type="button" onClick={()=>{if(year!==null)changeYear(year+1);}} disabled={year===null||year>=presentYear} aria-label="Próximo ano"><ChevronRight size={15}/></button>
      </div>
     </div>
     <label className="mk-map-control" htmlFor="map-month"><span>Mês</span>
      <select id="map-month" aria-label="Mês do período mapeado" disabled={year===null} value={month??""} onChange={e=>changeMonth(e.target.value?Number(e.target.value):null)}><option value="">{year===null?"Todos os meses":"Ano inteiro"}</option>{MARKETING_MONTHS.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select>
     </label>
    </div>
   </section>
   <div className="mk-geo-layout">
    <motion.section className="mk-geo-map-card" initial={reduce?false:{opacity:0,scale:.985}} animate={{opacity:1,scale:1}} transition={{duration:.65}} aria-label={`Mapa interativo de ${geographicLayer?registrosNome:layer==="leads"?"leads":"investimento"} por estado no Brasil`}>
      <div className="mk-geo-map-top"><div><span className="mk-geo-caption">DISTRIBUIÇÃO TERRITORIAL</span><h2>{geographicLayer?"Movimento por localidade":layer==="leads"?"Mapa de leads":"Mapa de investimento"} <span>/ Brasil</span></h2></div><div className="mk-geo-map-top-right">
      <button type="button" className="mk-geo-focus-btn" onClick={toggleFocus} aria-label={focus?"Sair do modo foco do mapa":"Ampliar mapa em modo foco"} title={focus?"Reduzir mapa":"Modo foco"}>{focus?<Minimize2 size={15}/>:<Maximize2 size={15}/>}<span>{focus?"Sair do foco":"Modo foco"}</span></button>
      <span className="mk-geo-map-mapnote"><MousePointer2 size={13}/> Toque em qualquer estado</span>{uf&&<button type="button" onClick={()=>{setUf(null);setCity(null);setModalUf(null);}}><RotateCcw size={13}/> Ver Brasil</button>}</div></div>
      {focus&&<div className="mk-geo-focus-tools">
       <span><b>MAPEAMENTO</b> · {geographicLayer?(clientesLayer?"Clientes com fechamento em":"Contratos fechados em"):layer==="leads"?"Leads captados em":"Investimento em"} {selectedPeriod}</span>
       <select aria-label="Ano no modo foco" value={year??"todos"} onChange={e=>changeYear(e.target.value==="todos"?null:Number(e.target.value))}><option value="todos">Todos os anos</option>{Array.from({length:presentYear-2019},(_,i)=>presentYear-i).map(y=><option key={y} value={y}>{y}</option>)}</select>
       <select aria-label="Mês no modo foco" disabled={year===null} value={month??""} onChange={e=>changeMonth(e.target.value?Number(e.target.value):null)}><option value="">{year===null?"Todos os meses":"Ano inteiro"}</option>{MARKETING_MONTHS.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select>
       <div role="group" aria-label="Modalidade no modo foco">{CHANNELS.map(opt=><button key={opt.value} type="button" onClick={()=>chooseChannel(opt.value)} aria-pressed={channel===opt.value} className={channel===opt.value?"is-on":""}>{opt.label}</button>)}</div>
       <div className="mk-geo-focus-zoom" role="group" aria-label="Controle de aproximação do mapa"><button type="button" aria-label="Reduzir zoom" title="Afastar" disabled={zoom<=1} onClick={()=>changeZoom(-.25)}><ZoomOut size={15}/></button><span>{Math.round(zoom*100)}%</span><button type="button" aria-label="Aumentar zoom" title="Aproximar" disabled={zoom>=3} onClick={()=>changeZoom(.25)}><ZoomIn size={15}/></button><button type="button" title="Restaurar" aria-label="Restaurar ampliação" onClick={()=>{setZoom(1);setPan({x:0,y:0});}}><RotateCcw size={13}/></button></div>
      </div>}
      <div className="mk-geo-map-stage">
       <svg viewBox="0 0 700 650" className="mk-geo-map-svg" role="group" aria-label="Mapa vetorial dos 26 estados e Distrito Federal, com contagens por UF e detalhes de localidades validadas"
         style={focus?{transform:`translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,transition:reduce?"none":"transform .25s cubic-bezier(.2,.7,.2,1)",cursor:zoom>1?"grab":undefined}:undefined}
         onWheel={e=>{if(focus){changeZoom(e.deltaY<0?.2:-.2);}}}
         onPointerDown={e=>{if(focus&&zoom>1&&e.target===e.currentTarget&&e.button===0){panRef.current={x:pan.x,y:pan.y,startX:e.clientX,startY:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);}}}
         onPointerMove={e=>{if(panRef.current){setPan({x:panRef.current.x+e.clientX-panRef.current.startX,y:panRef.current.y+e.clientY-panRef.current.startY});}}}
         onPointerUp={e=>{if(panRef.current){panRef.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}}
         onDoubleClick={e=>{if(focus&&e.target===e.currentTarget)changeZoom(.35);}}>
        <defs>
          <filter id="mk-map-shadow" x="-15%" y="-15%" width="130%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#4b5268" floodOpacity=".13"/></filter>
        </defs>
        <g filter="url(#mk-map-shadow)">
         {geometry.map(f=>{
           const code=f.properties.sigla;
           const total=geographicLayer&&ready?(intensidade.porUf[code]??0):0;
           const ratio=intensidade.pico>0?Math.round(100*total/intensidade.pico):0;
           const label=geographicLayer&&ready
            ?`${f.properties.nome}: ${cn(total)} ${registrosNome} no período e modalidade selecionados; ${ratio}% do movimento do estado líder`
            :`${f.properties.nome}: ${geographicLayer?"dados territoriais indisponíveis":"camada aguardando integração"}`;
           return <path key={code} d={f.path} style={{fill:corDoEstado(total,intensidade.pico)}} className={`mk-geo-state ${uf===code?"is-selected":""} ${hovered===code?"is-hovered":""} ${uf&&uf!==code?"is-muted":""}`} fillRule="evenodd" role="button" tabIndex={0} aria-label={label} aria-pressed={uf===code} onMouseEnter={()=>setHovered(code)} onMouseLeave={()=>setHovered(null)} onFocus={()=>setHovered(code)} onBlur={()=>setHovered(null)} onClick={()=>chooseUf(code)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseUf(code);}}}>
            <title>{label} · Clique para explorar as cidades</title>
           </path>;
         })}
        </g>
        {/* A visão nacional agrupa por UF; as localidades ficam no mapa ampliado. */}
        {geographicLayer&&ready&&<g className="mk-geo-state-counts">
         {Object.entries(intensidade.porUf).map(([code,total])=>{
          if(total<=0)return null;
          const [lon,lat]=UF_CENTER[code];const [x,y]=project(lon,lat);
          const label=`${code}: ${cn(total)} ${registrosNome}. Abrir localidades e contagens`;
          return <g key={code} role="button" tabIndex={0} aria-label={label} className="mk-geo-state-count"
           onClick={e=>{e.stopPropagation();chooseUf(code);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseUf(code);}}}>
           <rect x={x-18} y={y-29} width="36" height="18" rx="7"/>
           <text x={x} y={y-20} textAnchor="middle" dominantBaseline="central">{cn(total)}</text><title>{label}</title>
          </g>;
         })}
        </g>}
        <g className="mk-geo-labels" pointerEvents="none">
         {geometry.map(f=>{const [lon,lat]=UF_CENTER[f.properties.sigla]??[-50,-14];const [x,y]=project(lon,lat);return <g key={f.properties.sigla} opacity={uf && uf !== f.properties.sigla ? 0.46 : 1}><text x={x} y={y} textAnchor="middle" dominantBaseline="middle" className={`mk-geo-uf ${uf===f.properties.sigla?"selected":""} ${["DF","RJ","SE","AL","PB","RN","PE","ES"].includes(f.properties.sigla)?"small":""}`}>{f.properties.sigla}</text></g>;})}
        </g>
       </svg>
       <div className="mk-geo-compass" aria-hidden="true"><Crosshair size={16}/><span>N</span></div>
       <AnimatePresence mode="wait"><motion.div key={city&&isSelectedCity?city.municipioId:uf??"br"} className="mk-geo-selection" initial={reduce?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0,y:6}} transition={{duration:.23}}>
        <small>{city&&isSelectedCity?"CIDADE SELECIONADA":uf?"ESTADO SELECIONADO":hoveredName?"LOCALIZAÇÃO":"VISÃO NACIONAL"}</small>
        <strong>{city&&isSelectedCity?city.nome+", "+city.uf:stateName??hoveredName??"Todo o Brasil"}</strong>
        <span>{!geographicLayer?"Camada aguardando integração":ready?`${cn(stats.filtradas)} ${registrosNome} · ${stats.cidades} cidades`:"Indicadores ainda não conectados"}</span>
       </motion.div></AnimatePresence>

      </div>
      <div className="mk-geo-map-bottom"><div className="mk-geo-heat-key" aria-label="Escala de intensidade relativa por estado"><span>CALOR POR ESTADO</span><span className="mk-geo-heat-none" aria-hidden="true"/><span>Sem movimento</span><i/><span>Baixo</span><strong>{geographicLayer&&ready&&intensidade.pico>0?`Pico ${intensidade.estadoPico}: ${cn(intensidade.pico)}`:"Alto"}</strong></div><div className="mk-geo-map-source">{geographicLayer&&ready
         ?`${cidadesNoMapa.length} localidades com ${registrosNome} · selecione um estado para ver nomes e contagens`
         :"Cor por UF · pontos com localização validada"}</div></div>
      {(!ready||!geographicLayer)&&<div className="mk-geo-no-data" role="status"><DatabaseZap size={16}/><span>{state==="error"&&geographicLayer?error:layer==="leads"?"Leads por município: aguardando integração e validação de cidades do CRM.":layer==="investimento"?"Meta Ads regional: aguardando custos geográficos disponíveis e conciliação com o CRM.":"Sem cadastros/contratos válidos para o período e modalidade. Nenhum dado artificial foi simulado."}</span></div>}
    </motion.section>
    {geographicLayer?<PiePanel data={filteredData} channel={channel} onChannel={chooseChannel} selectedUf={uf} ready={ready} reduce={reduce} clientes={clientesLayer}/>:<section className="mk-geo-channel-card mk-ti-placeholder-side" aria-label="Situação da camada"><span className="mk-geo-caption">FONTE DE DADOS</span><h2>{layer==="leads"?"Leads e oportunidades":"Meta Ads e eficiência"}</h2><DatabaseZap size={30}/><p>{layer==="leads"?"Leads por cidade, fonte, campanha e etapa serão exibidos após validação das informações do CRM.":"Investimento, CPL e retorno por região dependem de custos oficiais do Meta Ads e atribuição conciliada às vendas."}</p><small>Sem dados validados · não são exibidas estimativas.</small></section>}
   </div>
   <MarketingTerritorialWorkspace layer={layer} ready={ready} year={year} month={month} channel={channel}
    uf={uf} origin={origin} points={filteredPoints} onOrigin={value=>{setOrigin(value);setCity(null);setModalUf(null);}}
    onCity={selectCity} onReport={openReport}/>
   <p className="mk-geo-disclaimer"><CircleHelp size={14}/>{!geographicLayer?"Nesta camada, as métricas só serão habilitadas após a conexão e auditoria dos provedores de origem. A seleção geográfica preserva apenas a malha do Brasil.":"Mapa geográfico real, com estados navegáveis. O estado muda de cor conforme o volume, e os pontos indicam referências oficiais das localidades, incluindo regiões administrativas do DF. As duas camadas usam a data real de fechamento do contrato: importada do CRM ou informada no Admin quando ausente. Registros sem data não entram no período. Não são somadas entre si e não incluem valores fictícios."}</p>
   <Portal><div className="mk mk-v2 mk-geo-page mk-state-portal">
    <AnimatePresence>{geographicLayer&&modalUf&&<MarketingStateModal key={modalUf} uf={modalUf}
        estado={geometry.find(x=>x.properties.sigla===modalUf)?.properties.nome??modalUf}
        ano={year} mes={month} canal={channel} pontos={filteredData.pontos} semCidade={semCidade.find(p=>p.uf===modalUf)} pronto={ready} clientes={clientesLayer} selectedId={city?.municipioId??null}
        onSelectCity={selectMunicipality} onOpenReport={openReport} onClose={closeState}/>}</AnimatePresence>
   </div></Portal>
   <AnimatePresence>{report&&<MarketingClientsReport key="report" ano={year} mes={month} canal={channel} uf={uf} origem={origin} clientes={clientesLayer} onClose={()=>setReport(false)}/>}</AnimatePresence>
 </div></main>;
}
