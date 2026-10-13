import { useEffect, useMemo, useState, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, Check, CircleHelp, Crosshair, DatabaseZap, FileText, CalendarDays, ChevronLeft, ChevronRight, Globe2, Layers3, MapPin, MousePointer2, RefreshCw, RotateCcw, ShieldCheck, X, Maximize2, Minimize2, FlaskConical, Users, ZoomIn, ZoomOut } from "lucide-react";
import { MarketingSectionNav } from "./MarketingSectionNav";
import { MarketingStateModal } from "./MarketingStateModal";
import { MarketingClientsReport } from "./MarketingClientsReport";
import { MarketingTerritorialWorkspace } from "./MarketingTerritorialWorkspace";
import { demoTerritorialSelection, type TerritorialLayer } from "./marketing-territorial-intelligence";
import { demoAllowed, demoRequested, demoSalesMap, demoSetUrl, DEMO_CLIENTS } from "./marketing-demo-data";
import type { CityWithSales } from "./marketing-state-city-data";
import { hojeSaoPaulo } from "../../lib/dataCivil";
import rawStates from "./brazil-states.geojson?raw";
import { EMPTY_SALES_MAP, isSalesMapResponse, resumoMapa, vendasNoCanal, type SalesChannel, type SalesMapPoint, type SalesMapResponse } from "./marketing-sales-map-data";
import { corDoEstado, mapaCalorPorEstado, cidadesComMovimento, movimentoSemCidade } from "./marketing-state-heat";
import "./marketing-experience.css";
import "./marketing-mapping-sales.css";
import "./marketing-territorial-intelligence.css";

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
function PiePanel({data,channel,onChannel,selectedUf,ready,reduce,demo}:{data:SalesMapResponse;channel:SalesChannel;onChannel:(channel:SalesChannel)=>void;selectedUf:string|null;ready:boolean;reduce:boolean|null;demo:boolean}) {
 const stats=resumoMapa(data.pontos,"ambos",selectedUf);
 const all=stats.online+stats.presencial;
 const percentageOnline=all?stats.online/all:0;
 const onlinePct=all?Math.round(100*percentageOnline):null;
 const presencialPct=all?100-onlinePct!:null;
 return <section className="mk-geo-channel-card" aria-label="Comparação de contratos online e presencial">
  <div className="mk-geo-panel-heading"><span className="mk-geo-caption">CANAIS DE CONTRATAÇÃO</span><span className="mk-geo-panel-symbol"><Layers3 size={17}/></span></div>
  <h2>Online <em>vs.</em> Presencial</h2>
  <p className="mk-geo-panel-description">Distribuição de contratos {selectedUf?`em ${selectedUf}`:"no Brasil"}</p>
  <div className="mk-geo-pie-wrap">
   <svg viewBox="0 0 226 226" role="img" aria-label={all?`Online ${onlinePct} por cento, presencial ${presencialPct} por cento`:"Sem percentuais de vendas disponíveis"} className="mk-geo-pie">
    <defs><linearGradient id="mk-pie-online" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#a96784"/><stop offset="1" stopColor="#d6a4b5"/></linearGradient><linearGradient id="mk-pie-presencial" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ffb299"/><stop offset="1" stopColor="#ef816f"/></linearGradient></defs>
    <circle cx="113" cy="113" r="84" stroke="#eadedc" strokeWidth="2" fill="#f9fafc" strokeDasharray={all?undefined:"3 6"}/>
    {all>0&&<g className="mk-geo-pie-slices">
      {stats.online>0&&<motion.path d={pieSlice(0,percentageOnline)} fill="url(#mk-pie-online)" stroke="#fff" strokeWidth={2.2} role="button" tabIndex={0} aria-label={`Filtrar online: ${stats.online} contratos`} onClick={()=>onChannel("online")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onChannel("online");}}} initial={reduce?false:{opacity:0}} animate={{opacity:channel==="presencial"?.43:1}} transition={{duration:.5}} />}
      {stats.presencial>0&&<motion.path d={pieSlice(percentageOnline,1)} fill="url(#mk-pie-presencial)" stroke="#fff" strokeWidth={2.2} role="button" tabIndex={0} aria-label={`Filtrar presencial: ${stats.presencial} contratos`} onClick={()=>onChannel("presencial")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onChannel("presencial");}}} initial={reduce?false:{opacity:0}} animate={{opacity:channel==="online"?.43:1}} transition={{duration:.5}} />}
    </g>}
    <circle cx="113" cy="113" r="46" fill="#fff" stroke="#f4f3f7" strokeWidth={1.2} />
    <text x="113" y="109" textAnchor="middle" className="mk-geo-pie-total">{all?cn(all):"—"}</text>
    <text x="113" y="127" textAnchor="middle" className="mk-geo-pie-sub">{all?"CONTRATOS":"SEM DADOS"}</text>
   </svg>
  </div>
  <div className="mk-geo-channel-legend" aria-label="Filtrar por canal">
   <button className={`mk-geo-legend-row ${channel==="online"?"is-on":""}`} type="button" onClick={()=>onChannel(channel==="online"?"ambos":"online")} aria-pressed={channel==="online"}>
    <span className="mk-geo-legend-dot online"/><span><b>Online</b><small>Contratos digitais</small></span><strong>{ready?cn(stats.online):"—"}</strong><em>{onlinePct===null?"—":onlinePct+"%"}</em>
   </button>
   <button className={`mk-geo-legend-row ${channel==="presencial"?"is-on":""}`} type="button" onClick={()=>onChannel(channel==="presencial"?"ambos":"presencial")} aria-pressed={channel==="presencial"}>
    <span className="mk-geo-legend-dot presencial"/><span><b>Presencial</b><small>Atendimento na unidade</small></span><strong>{ready?cn(stats.presencial):"—"}</strong><em>{presencialPct===null?"—":presencialPct+"%"}</em>
   </button>
  </div>
  <div className="mk-geo-pie-footer"><span className="mk-geo-signal"/>{demo?"Dados exclusivamente fictícios para demonstração":ready?"Dados sincronizados de contratos classificados":"Aguardando classificação dos contratos"}</div>
 </section>;
}
export default function MarketingMappingSales(){
 const reduce=useReducedMotion();const [channel,setChannel]=useState<SalesChannel>("ambos");const [uf,setUf]=useState<string|null>(null);
 const [layer,setLayer]=useState<TerritorialLayer>("contratos");const [origin,setOrigin]=useState("");
 const [demo,setDemo]=useState(demoRequested);const [focus,setFocus]=useState(false);
 const [zoom,setZoom]=useState(1);
 const [pan,setPan]=useState({x:0,y:0});
 const panRef=useRef<{x:number;y:number;startX:number;startY:number}|null>(null);
 function changeZoom(direction:number){setZoom(v=>{const next=Math.min(3,Math.max(1,Math.round((v+direction)*100)/100));if(next===1)setPan({x:0,y:0});return next;});}
 function toggleFocus(){setFocus(v=>{if(v){setZoom(1);setPan({x:0,y:0});}return !v;});}
 const presentYear=Number(hojeSaoPaulo().slice(0,4));const [year,setYear]=useState(presentYear);const [modalUf,setModalUf]=useState<string|null>(null);
 const [city,setCity]=useState<{municipioId:string;nome:string;uf:string}|null>(null);const [hovered,setHovered]=useState<string|null>(null);
 const [report,setReport]=useState(false);
 const [data,setData]=useState<SalesMapResponse>(EMPTY_SALES_MAP);const [state,setState]=useState<"loading"|"loaded"|"error">("loading");const [error,setError]=useState("");
 const [rev,setRev]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setState("loading");setError("");setData({...EMPTY_SALES_MAP,ano:year});
  if(demo){setData(demoSalesMap(year));setState("loaded");return ()=>controller.abort();}
  fetch("/api/admin/marketing/vendas-mapa?ano="+year,{credentials:"same-origin",cache:"no-store",signal:controller.signal})
  .then(async response=>{const result:unknown=await response.json();if(!response.ok)throw new Error(typeof result==="object"&&result&&"erro" in result?String(result.erro):"Não foi possível carregar o mapa.");if(!isSalesMapResponse(result)||result.ano!==year)throw new Error("Resposta inválida ou com ano diferente do selecionado.");return result;})
  .then(result=>{if(!controller.signal.aborted){setData(result);setState("loaded");}})
  .catch(e=>{if(!controller.signal.aborted&&e?.name!=="AbortError"){setState("error");setError(e instanceof Error?e.message:"Falha ao consultar os indicadores.");}});
  return()=>controller.abort();
 },[rev,year,demo]);
 useEffect(()=>{if(!report)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setReport(false)};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[report]);
 const ready=data.status==="pronto"&&state==="loaded";
 useEffect(()=>{
  if(!focus)return;
  const prev=document.body.style.overflow;document.body.style.overflow="hidden";
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!modalUf&&!report)setFocus(false);};
  window.addEventListener("keydown",key);
  return()=>{document.body.style.overflow=prev;window.removeEventListener("keydown",key);};
 },[focus,modalUf,report]);
 const filteredPoints=useMemo(()=>demo&&origin?demoTerritorialSelection(DEMO_CLIENTS,year,channel,origin):data.pontos,[data.pontos,demo,year,channel,origin]);
 const filteredData=useMemo(()=>({...data,pontos:filteredPoints}),[data,filteredPoints]);
 // Pico nacional constante quando apenas uma UF é selecionada, mas respeitando ano, modalidade e origem.
 const semCidade=useMemo(()=>demo?[]:(data.semCidadePorUf??[]),[demo,data.semCidadePorUf]);
 const intensidade=useMemo(()=>mapaCalorPorEstado(filteredPoints,channel,semCidade),[filteredPoints,channel,semCidade]);
 const cidadesNoMapa=useMemo(()=>layer==="contratos"&&ready?cidadesComMovimento(filteredPoints,channel):[],[layer,ready,filteredPoints,channel]);
 // Evita centenas de animações/elementos SVG sobrepostos em bases territoriais grandes.
 // Todos os municípios seguem disponíveis no modal e ranking.
 const cidadesVisiveis=useMemo(()=>cidadesNoMapa
  .filter(p=>!uf||p.uf===uf).slice(0,240),[cidadesNoMapa,uf]);
 const maiorCidade=cidadesNoMapa[0]?.volume??0;
 const movimentoUfSemCidade=useMemo(()=>layer==="contratos"&&ready?movimentoSemCidade(semCidade,channel):{},[layer,ready,semCidade,channel]);
 const sales=useMemo(()=>layer==="contratos"?filteredPoints.filter(p=>(!uf||p.uf===uf)&&vendasNoCanal(p,channel)>0):[],[filteredPoints,uf,channel,layer]);
 const stats=useMemo(()=>resumoMapa(filteredPoints,channel,uf),[filteredPoints,channel,uf]);
 const stateName=uf?geometry.find(f=>f.properties.sigla===uf)?.properties.nome:undefined;
 const hoveredName=hovered?geometry.find(f=>f.properties.sigla===hovered)?.properties.nome:null;
 const isSelectedCity=city&&sales.some(p=>p.municipioId===city.municipioId);
 function chooseUf(code:string){setUf(code);setCity(null);setModalUf(layer==="contratos"?code:null);}
 function chooseChannel(next:SalesChannel){setChannel(next);setCity(null);}
 function changeYear(next:number){if(next<2020||next>presentYear)return;setYear(next);setUf(null);setCity(null);setModalUf(null);}
 const selectCity=(point:Pick<SalesMapPoint,"municipioId"|"municipio"|"uf">)=>{setCity({municipioId:point.municipioId,nome:point.municipio,uf:point.uf});setUf(point.uf);setModalUf(point.uf);};
 const selectMunicipality=(next:CityWithSales)=>{setCity({municipioId:next.municipioId,nome:next.nome,uf:next.uf});setUf(next.uf);};
 const closeState=()=>setModalUf(null);
 function openReport(){setModalUf(null);setReport(true);}
 function chooseLayer(next:TerritorialLayer){setLayer(next);setCity(null);setModalUf(null);setReport(false);setOrigin("");}
 function toggleDemo(){
  if(!demoAllowed())return;
  const next=!demo;demoSetUrl(next);setDemo(next);setUf(null);setCity(null);setModalUf(null);setReport(false);setOrigin("");setLayer("contratos");
 }
 return <main className={`mk mk-v2 mk-geo-page ${focus?"mk-geo-focus-active":""} ${demo?"mk-geo-demo-active":""}`}><div className="mk-shell">
   <header className="mk-compact-nav"><div className="mk-brand"><span className="mk-brand-crest">S.</span><span><b>SRA. LUCK</b><small>MARKETING · INTELIGÊNCIA</small></span></div><span className="mk-compact-nav-middle">Inteligência territorial</span><div className="mk-compact-nav-actions"><a href="/admin/visao-geral"><ArrowLeft size={15}/> Painel</a></div></header>
   <MarketingSectionNav active="vendas"/>
   {demo&&<div className="mk-geo-demo-banner"><FlaskConical size={16}/><span>DEMONSTRAÇÃO FICTÍCIA · {DEMO_CLIENTS.length} clientes, 27 unidades federativas. Os totais abaixo não são vendas reais.</span><nav aria-label="Explorar a base fictícia"><a href="/admin/visao-geral?demo=1">Visão geral</a><a href="/admin/financeiro?demo=1">Financeiro</a><a href="/admin/clientes?demo=1">Clientes & contratos <ArrowUpRight size={13}/></a></nav></div>}
   <motion.header className="mk-geo-head" initial={reduce?false:{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:.5}}>
      <div><span className="mk-kicker"><Globe2 size={13}/> INTELIGÊNCIA GEOGRÁFICA · BRASIL</span><h1>Onde as vendas <span>acontecem.</span></h1><p>Explore a distribuição dos contratos por cidade e entenda o alcance territorial da Sra. Luck.</p></div>
      <div className="mk-geo-head-actions">{demoAllowed()&&<button type="button" className="mk-geo-demo-toggle" aria-pressed={demo} onClick={toggleDemo}><FlaskConical size={14}/>{demo?"Sair da demonstração":"Testar com 162 clientes"}</button>}
      <button type="button" className="mk-geo-report-link" onClick={()=>setReport(true)}><FileText size={14}/> Relatório de clientes <ArrowUpRight size={13}/></button></div>
   </motion.header>
   <div className="mk-geo-command mk-ti-command">
    <div className="mk-ti-layer-switch" role="group" aria-label="Camada de inteligência territorial">
     {([{key:"contratos",title:"Contratos"},{key:"leads",title:"Leads"},{key:"investimento",title:"Investimento"}] as const).map(o=><button type="button" key={o.key} aria-pressed={layer===o.key} className={layer===o.key?"active":""} onClick={()=>chooseLayer(o.key)}>{o.title}</button>)}
    </div>
    <div className="mk-geo-filters" role="group" aria-label="Filtrar modalidade de contratação">
      <span className="mk-geo-filters-label">MODALIDADE</span>
      {CHANNELS.map(opt=><button key={opt.value} type="button" disabled={layer!=="contratos"} className={`mk-geo-filter ${channel===opt.value?"active":""} ${opt.value}`} aria-pressed={channel===opt.value} onClick={()=>chooseChannel(opt.value)}>{channel===opt.value&&<Check size={13}/>} {opt.label}</button>)}
    </div>
    <div className="mk-geo-year" role="group" aria-label="Filtrar contratos por ano de fechamento">
      <button type="button" onClick={()=>changeYear(year-1)} disabled={year<=2020} aria-label="Ano anterior"><ChevronLeft size={17}/></button>
      <label><CalendarDays size={15}/><span>{layer==="contratos"?"FECHAMENTO":"PERÍODO"}</span><select aria-label="Ano de fechamento do contrato" value={year} onChange={e=>changeYear(Number(e.target.value))}>
       {Array.from({length:presentYear-2019},(_,i)=>presentYear-i).map(y=><option key={y} value={y}>{y}</option>)}
      </select></label>
      <button type="button" onClick={()=>changeYear(year+1)} disabled={year>=presentYear} aria-label="Próximo ano"><ChevronRight size={17}/></button>
     </div>
    <div className="mk-geo-command-right"><span className={`mk-geo-data-status ${layer==="contratos"&&ready?"has-data":""}`}><span/>{layer!=="contratos"?"Integração pendente":state==="loading"?"Consultando dados":state==="error"?"Consulta indisponível":demo?"Demonstração fictícia":ready?"Dados disponíveis":"Integração pendente"}</span><button type="button" onClick={()=>setRev(n=>n+1)} aria-label="Atualizar indicadores" title="Atualizar indicadores"><RefreshCw size={16} className={state==="loading"?"mk-geo-spin":""}/></button></div>
   </div>
   <div className="mk-geo-layout">
    <motion.section className="mk-geo-map-card" initial={reduce?false:{opacity:0,scale:.985}} animate={{opacity:1,scale:1}} transition={{duration:.65}} aria-label={`Mapa interativo de ${layer==="contratos"?"vendas":layer==="leads"?"leads":"investimento"} por estado no Brasil`}>
      <div className="mk-geo-map-top"><div><span className="mk-geo-caption">DISTRIBUIÇÃO TERRITORIAL</span><h2>{layer==="contratos"?"Mapa de calor":layer==="leads"?"Mapa de leads":"Mapa de investimento"} <span>/ Brasil</span></h2></div><div className="mk-geo-map-top-right">
      <button type="button" className="mk-geo-focus-btn" onClick={toggleFocus} aria-label={focus?"Sair do modo foco do mapa":"Ampliar mapa em modo foco"} title={focus?"Reduzir mapa":"Modo foco"}>{focus?<Minimize2 size={15}/>:<Maximize2 size={15}/>}<span>{focus?"Sair do foco":"Modo foco"}</span></button>
      <span className="mk-geo-map-mapnote"><MousePointer2 size={13}/> Toque em qualquer estado</span>{uf&&<button type="button" onClick={()=>{setUf(null);setCity(null);setModalUf(null);}}><RotateCcw size={13}/> Ver Brasil</button>}</div></div>
      {focus&&<div className="mk-geo-focus-tools">
       <span><b>{demo?"DEMONSTRAÇÃO":"MAPEAMENTO"}</b> · {layer==="contratos"?"Contratos fechados em":layer==="leads"?"Leads captados em":"Investimento em"}</span>
       <select aria-label="Ano no modo foco" value={year} onChange={e=>changeYear(Number(e.target.value))}>{Array.from({length:presentYear-2019},(_,i)=>presentYear-i).map(y=><option key={y} value={y}>{y}</option>)}</select>
       <div role="group" aria-label="Modalidade no modo foco">{CHANNELS.map(opt=><button key={opt.value} type="button" onClick={()=>chooseChannel(opt.value)} aria-pressed={channel===opt.value} className={channel===opt.value?"is-on":""}>{opt.label}</button>)}</div>
       <div className="mk-geo-focus-zoom" role="group" aria-label="Controle de aproximação do mapa"><button type="button" aria-label="Reduzir zoom" title="Afastar" disabled={zoom<=1} onClick={()=>changeZoom(-.25)}><ZoomOut size={15}/></button><span>{Math.round(zoom*100)}%</span><button type="button" aria-label="Aumentar zoom" title="Aproximar" disabled={zoom>=3} onClick={()=>changeZoom(.25)}><ZoomIn size={15}/></button><button type="button" title="Restaurar" aria-label="Restaurar ampliação" onClick={()=>{setZoom(1);setPan({x:0,y:0});}}><RotateCcw size={13}/></button></div>
       {demo&&<a href="/admin/clientes?demo=1"><Users size={13}/> Clientes fictícias</a>}
      </div>}
      <div className="mk-geo-map-stage">
       <div className="mk-geo-map-fog mk-geo-map-fog-a" aria-hidden="true"/><div className="mk-geo-map-fog mk-geo-map-fog-b" aria-hidden="true"/>
       <svg viewBox="0 0 700 650" className="mk-geo-map-svg" role="group" aria-label="Mapa vetorial dos 26 estados e Distrito Federal, com calor por UF e ondas nos municípios com vendas confirmadas"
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
           const total=layer==="contratos"&&ready?(intensidade.porUf[code]??0):0;
           const ratio=intensidade.pico>0?Math.round(100*total/intensidade.pico):0;
           const label=layer==="contratos"&&ready
            ?`${f.properties.nome}: ${cn(total)} contratos ${demo?"fictícios ":""}no ano e modalidade selecionados; ${ratio}% do movimento do estado líder`
            :`${f.properties.nome}: ${layer==="contratos"?"dados de movimento ainda não integrados":"camada aguardando integração"}`;
           return <path key={code} d={f.path} style={{fill:corDoEstado(total,intensidade.pico)}} className={`mk-geo-state ${uf===code?"is-selected":""} ${hovered===code?"is-hovered":""} ${uf&&uf!==code?"is-muted":""}`} fillRule="evenodd" role="button" tabIndex={0} aria-label={label} aria-pressed={uf===code} onMouseEnter={()=>setHovered(code)} onMouseLeave={()=>setHovered(null)} onFocus={()=>setHovered(code)} onBlur={()=>setHovered(null)} onClick={()=>chooseUf(code)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseUf(code);}}}>
            <title>{label} · Clique para explorar as cidades</title>
           </path>;
         })}
        </g>
        {/* Uma marca por município informado: coordenada do centroide IBGE, não da pessoa.
            Só cidades com volume validado recebem ondas. 36 maiores animam para evitar poluição. */}
        {layer==="contratos"&&ready&&<g className="mk-geo-city-signals">
         {cidadesVisiveis.map((p,i)=>{
          const [x,y]=project(p.longitude,p.latitude);
          const ratio=maiorCidade>0?p.volume/maiorCidade:0;
          const radius=3.8+Math.sqrt(ratio)*4.2;
          const isActive=city?.municipioId===p.municipioId;
          const isMuted=Boolean(uf&&uf!==p.uf);
          const wave=!reduce&&i<36&&!isMuted;
          const label=`${p.municipio}, ${p.uf}: ${cn(p.volume)} contratos ${demo?"fictícios":""} em ${year}, ${channel}`;
          return <g key={p.municipioId} className={`mk-geo-city-point ${isActive?"is-active":""} ${isMuted?"is-muted":""}`}
           role="button" tabIndex={0} aria-label={label} aria-pressed={isActive}
           onClick={e=>{e.stopPropagation();selectCity(p);}}
           onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selectCity(p);}}}>
           {wave&&<circle cx={x} cy={y} r={radius+3.2} className="mk-geo-city-wave"
            style={{animationDelay:`${-(i%11)*.23}s`}}/>}
           <circle cx={x} cy={y} r={radius+1.2} className="mk-geo-city-halo" />
           <circle cx={x} cy={y} r={radius} className="mk-geo-city-core" style={{opacity:.65+.35*ratio}}/>
           <circle cx={x} cy={y} r={Math.max(12,radius+4)} fill="transparent" className="mk-geo-city-hit"/>
           <title>{label} · Abrir detalhes desta cidade</title>
          </g>;
         })}
        </g>}
        {/* Fallback ESTADUAL somente quando a fonte confirma UF sem município.
            Nunca posicionar um registro sem cidade em um centroide municipal arbitrário. */}
        {layer==="contratos"&&ready&&<g className="mk-geo-uf-only-signals">
         {Object.entries(movimentoUfSemCidade).map(([code,total])=>{
          if(total<=0)return null;
          const [lon,lat]=UF_CENTER[code]??[-50,-14];
          const [x,y]=project(lon,lat);
          const label=`${code}: ${cn(total)} contratos com estado informado, mas cidade ausente`;
          return <g key={code} role="button" tabIndex={0} className={`mk-geo-uf-only ${uf&&uf!==code?"is-muted":""}`}
           aria-label={label} onClick={e=>{e.stopPropagation();chooseUf(code);}}
           onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseUf(code);}}}>
           {!reduce&&<circle cx={x} cy={y} r="12" className="mk-geo-uf-only-wave"/>}
           <circle cx={x} cy={y} r="9" className="mk-geo-uf-only-ring"/>
           <circle cx={x} cy={y} r="3.3" className="mk-geo-uf-only-core"/>
           <circle cx={x} cy={y} r="14" fill="transparent" className="mk-geo-city-hit"/>
           <title>{label} · Abrir estado</title>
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
        <span>{layer!=="contratos"?"Camada aguardando integração":ready?`${cn(stats.filtradas)} contratos · ${stats.cidades} cidades`:"Indicadores ainda não conectados"}</span>
       </motion.div></AnimatePresence>
       <AnimatePresence>{layer==="contratos"&&modalUf&&<MarketingStateModal key={modalUf} uf={modalUf}
        estado={geometry.find(x=>x.properties.sigla===modalUf)?.properties.nome??modalUf}
        ano={year} canal={channel} pontos={filteredData.pontos} pronto={ready} demo={demo} selectedId={city?.municipioId??null}
        onSelectCity={selectMunicipality} onOpenReport={openReport} onClose={closeState}/>}</AnimatePresence>
      </div>
      <div className="mk-geo-map-bottom"><div className="mk-geo-heat-key" aria-label="Escala de intensidade relativa por estado"><span>CALOR POR ESTADO</span><span className="mk-geo-heat-none" aria-hidden="true"/><span>Sem movimento</span><i/><span>Baixo</span><strong>{layer==="contratos"&&ready&&intensidade.pico>0?`Pico ${intensidade.estadoPico}: ${cn(intensidade.pico)}`:"Alto"}</strong></div><div className="mk-geo-map-source">{layer==="contratos"&&ready
         ?`${cidadesNoMapa.length} cidades com contratos · ${cidadesVisiveis.length===cidadesNoMapa.length?"ondas por município":`até ${cidadesVisiveis.length} pontos principais visíveis`}${Object.keys(movimentoUfSemCidade).length?" · marcador estadual quando cidade ausente":""}`
         :"Cor por UF · ondas somente com localização validada"}{demo?" · DADOS FICTÍCIOS":""}</div></div>
      {(!ready||layer!=="contratos")&&<div className="mk-geo-no-data" role="status"><DatabaseZap size={16}/><span>{state==="error"&&layer==="contratos"?error:layer==="leads"?"Leads por município: aguardando integração e validação de cidades do CRM.":layer==="investimento"?"Meta Ads regional: aguardando custos geográficos disponíveis e conciliação com o CRM.":"Os estados permanecerão cinza até que os contratos por ano e modalidade sejam integrados. Nenhuma venda real foi simulada."}</span></div>}
    </motion.section>
    {layer==="contratos"?<PiePanel data={filteredData} channel={channel} onChannel={chooseChannel} selectedUf={uf} ready={ready} reduce={reduce} demo={demo}/>:<section className="mk-geo-channel-card mk-ti-placeholder-side" aria-label="Situação da camada"><span className="mk-geo-caption">FONTE DE DADOS</span><h2>{layer==="leads"?"Leads e oportunidades":"Meta Ads e eficiência"}</h2><DatabaseZap size={30}/><p>{layer==="leads"?"Leads por cidade, fonte, campanha e etapa serão exibidos após validação das informações do CRM.":"Investimento, CPL e retorno por região dependem de custos oficiais do Meta Ads e atribuição conciliada às vendas."}</p><small>Sem dados validados · não são exibidas estimativas.</small></section>}
   </div>
   <MarketingTerritorialWorkspace layer={layer} demo={demo} ready={ready} year={year} channel={channel}
    uf={uf} origin={origin} points={filteredPoints} onOrigin={value=>{setOrigin(value);setCity(null);setModalUf(null);}}
    onCity={selectCity} onReport={openReport}/>
   <p className="mk-geo-disclaimer"><CircleHelp size={14}/>{layer!=="contratos"?"Nesta camada, as métricas só serão habilitadas após a conexão e auditoria dos provedores de origem. A seleção geográfica preserva apenas a malha do Brasil.":demo?"Modo demonstração: 162 contratos e clientes inteiramente fictícios compartilhados com o cadastro de teste, o gráfico e o relatório. Nenhuma informação é gravada no Supabase/CRM.":"Mapa geográfico real, com estados navegáveis. O estado muda de cor conforme o volume, e as ondas aparecem somente nos centroides municipais verificados. Marcadores estaduais só representam contratos com UF conhecida e município ausente; a escala usa o pico nacional no ano e modalidade selecionados. Os dados reais do CRM/cadastro ainda não foram integrados. Não representa uma projeção estatística enquanto não houver histórico suficiente."}</p>
   <AnimatePresence>{report&&<MarketingClientsReport key="report" ano={year} canal={channel} uf={uf} origem={origin} demo={demo} onClose={()=>setReport(false)}/>}</AnimatePresence>
 </div></main>;
}
