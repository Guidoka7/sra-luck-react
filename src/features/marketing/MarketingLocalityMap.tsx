import { useMemo } from "react";
import dfRegions from "./df-regioes-limites.json";
import { normalizeLocality } from "./marketing-locality-catalog";
import rawStates from "./brazil-states.geojson?raw";
import type { CityWithSales } from "./marketing-state-city-data";
import type { SalesMapPoint } from "./marketing-sales-map-data";

type Props={uf:string;rows:CityWithSales[];points:SalesMapPoint[];selectedId:string|null;onSelect:(row:CityWithSales)=>void};
type Feature={properties:{sigla:string};geometry:{type:string;coordinates:number[][][]|number[][][][]}};
const states=(JSON.parse(rawStates) as {features:Feature[]}).features;
/** Numbered labels may be displaced, with a leader to the unchanged geographic point. */
export function localityLabels(points:{x:number;y:number}[]){
 const used:{x:number;y:number}[]=[];
 return points.map(p=>{
  let label={...p};
  for(let attempt=0;attempt<150;attempt++){
   const distance=attempt===0?0:15*Math.ceil(attempt/12), angle=attempt*Math.PI/6;
   const candidate={x:Math.max(16,Math.min(484,p.x+Math.cos(angle)*distance)),y:Math.max(16,Math.min(274,p.y+Math.sin(angle)*distance))};
   if(used.every(other=>Math.hypot(other.x-candidate.x,other.y-candidate.y)>=28)){label=candidate;break;}
  }
  used.push(label);return {...p,labelX:label.x,labelY:label.y};
 });
}
export function MarketingLocalityMap({uf,rows,points,selectedId,onSelect}:Props){
 const map=useMemo(()=>{
  const feature=states.find(f=>f.properties.sigla===uf);if(!feature)return null;
  const polygons=feature.geometry.type==="Polygon"?[feature.geometry.coordinates as number[][][]]:feature.geometry.coordinates as number[][][][];
  const regionalPolygons=uf==="DF"?dfRegions.regioes:[];
  const regionPolygons=(g:{type:string;coordinates:unknown}):number[][][][]=>g.type==="Polygon"?[g.coordinates as number[][][]]:g.coordinates as number[][][][];
  const positions=(regionalPolygons.length?regionalPolygons.flatMap(r=>regionPolygons(r.geometry)).flat():polygons.flat()).flat();
  const minLon=Math.min(...positions.map(p=>p[0])),maxLon=Math.max(...positions.map(p=>p[0]));
  const minLat=Math.min(...positions.map(p=>p[1])),maxLat=Math.max(...positions.map(p=>p[1]));
  const cos=Math.cos((minLat+maxLat)/2*Math.PI/180);
  const scale=Math.min(440/((maxLon-minLon)*cos),230/(maxLat-minLat));
  const width=(maxLon-minLon)*cos*scale,height=(maxLat-minLat)*scale;
  const project=(lon:number,lat:number)=>({x:(500-width)/2+(lon-minLon)*cos*scale,y:(290-height)/2+(maxLat-lat)*scale});
  const path=(rings:number[][][])=>rings.map(ring=>ring.map(([lon,lat],i)=>{const p=project(lon,lat);return `${i?"L":"M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;}).join("")+"Z").join("");
  const outline=polygons.map(path).join("");
  const regions=regionalPolygons.map(region=>{
   const name=normalizeLocality(region.nome==="SCIA"?"SCIA/Estrutural":region.nome);
   const row=rows.find(r=>normalizeLocality(r.nome)===name);
   return {name:region.nome,id:region.codigo,path:regionPolygons(region.geometry).map(path).join(""),row};
  });
  // Generic Brasília is an aggregate with no RA; never put it on Plano Piloto.
  const located=rows.filter(r=>uf!=="DF"||r.municipioId!=="5300108").slice(0,60).flatMap(row=>{
   const point=points.find(p=>p.municipioId===row.municipioId);return point?[{row,...project(point.longitude,point.latitude)}]:[];
  });
  const labels=localityLabels(located);
  return {outline,regions,located:located.map((p,i)=>({...p,...labels[i],rank:rows.indexOf(p.row)+1}))};
 },[uf,rows,points]);
 if(!map||!rows.length)return null;
 const unassigned=uf==="DF"?rows.find(r=>r.municipioId==="5300108"):undefined;
 if(!map.located.length)return <section className="mk-locality-empty" role="status">
  <strong>Região da cliente ainda não informada</strong>
  <p>{unassigned?.volume??0} {unassigned?.volume===1?"cadastro informa":"cadastros informam"} apenas Brasília/DF. Para localizar no mapa, informe a região no perfil da cliente, como Ceilândia, Planaltina ou Taguatinga.</p>
 </section>;
 return <><section className="mk-locality-map" aria-label={`Mapa de localidades de ${uf}`}>
  <div><strong>{uf==="DF"?"Regiões do Distrito Federal":"Localidades do estado"}</strong><span>Números correspondem ao ranking abaixo</span></div>
  <svg viewBox="0 0 500 290" role="group" aria-label="Pontos fixos por localidade; selecione um número para ver a contagem">
   {map.regions.length?map.regions.map(region=><path key={region.id} d={region.path} className={`mk-locality-region ${region.row?"has-movement":""} ${region.row?.municipioId===selectedId?"is-selected":""}`}>
    <title>{`${region.name}${region.row?` · ${region.row.volume}`:" · referência territorial"}`}</title>
   </path>):<path d={map.outline} className="mk-locality-outline"/>}
   {map.located.map(p=><g key={p.row.municipioId} role="button" tabIndex={0} aria-label={`${p.rank}. ${p.row.nome}: ${p.row.volume}`} aria-pressed={p.row.municipioId===selectedId} className={p.row.municipioId===selectedId?"selected":""} onClick={()=>onSelect(p.row)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(p.row);}}}>
    <line x1={p.x} y1={p.y} x2={p.labelX} y2={p.labelY}/><circle cx={p.x} cy={p.y} r="3" className="mk-locality-anchor"/>
    <circle cx={p.labelX} cy={p.labelY} r="12" className="mk-locality-number"/><text x={p.labelX} y={p.labelY} textAnchor="middle" dominantBaseline="central">{p.rank}</text><title>{`${p.row.nome} · ${p.row.volume}`}</title>
   </g>)}
  </svg>
  <small>{uf==="DF"?"Limites das 35 regiões administrativas · referências territoriais oficiais.":"Referências das localidades, sem indicar o endereço da cliente."}{rows.length>60?" As 60 principais aparecem no mapa; todas estão no ranking.":""}</small>
 </section>{unassigned&&<div className="mk-locality-unassigned"><strong>{unassigned.volume} {unassigned.volume===1?"cadastro sem região":"cadastros sem região"}</strong><p>Brasília/DF sem região informada aparece no ranking e no total, mas não é atribuída a uma região no mapa.</p></div>}</>;
}
