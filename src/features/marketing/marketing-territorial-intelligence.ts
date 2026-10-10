import type { DemoClient } from "./marketing-demo-data";
import type { SalesChannel, SalesMapPoint } from "./marketing-sales-map-data";
import { vendasNoCanal } from "./marketing-sales-map-data";

export type TerritorialLayer = "contratos" | "leads" | "investimento";
export type TerritorialView = "cidades" | "evolucao" | "origens";
export type RankedCity = SalesMapPoint & { contratos: number };

const collator = new Intl.Collator("pt-BR", { sensitivity:"base" });
const inScope = (c:DemoClient, year:number, channel:SalesChannel, uf:string|null, origin:string) =>
 Number(c.fechadoEm.slice(0,4))===year && (!uf || c.uf===uf) &&
 (channel==="ambos" || c.modalidade===channel) && (!origin || c.origem===origin);

/** Only the existing isolated demo records may be filtered by origin in the browser.
 * Real records require server-side authenticated, audited filtering.
 */
export function demoTerritorialSelection(clients:readonly DemoClient[],year:number,channel:SalesChannel,origin:string){
 const points = new Map<string,SalesMapPoint>();
 for(const c of clients){
  if(!inScope(c,year,channel,null,origin))continue;
  let p=points.get(c.municipioId);
  if(!p){p={municipioId:c.municipioId,municipio:c.municipio,uf:c.uf,latitude:c.latitude,longitude:c.longitude,online:0,presencial:0};points.set(c.municipioId,p);}
  p[c.modalidade]++;
 }
 return [...points.values()];
}
export function rankingTerritorialCities(points:readonly SalesMapPoint[],channel:SalesChannel,uf:string|null){
 return points.filter(p=>(!uf||p.uf===uf)&&vendasNoCanal(p,channel)>0)
  .map(p=>({...p,contratos:vendasNoCanal(p,channel)}))
  .sort((a,b)=>b.contratos-a.contratos||collator.compare(a.municipio,b.municipio)||collator.compare(a.uf,b.uf));
}
export function demoOrigins(clients:readonly DemoClient[],year:number,channel:SalesChannel,uf:string|null){
 const counts=new Map<string,number>();
 for(const c of clients){
  if(!inScope(c,year,channel,uf,""))continue;
  const origin=c.origem.trim()||"Sem fonte identificada";
  counts.set(origin,(counts.get(origin)||0)+1);
 }
 return [...counts.entries()].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||collator.compare(a.name,b.name));
}
export function demoMonthlyContracts(clients:readonly DemoClient[],year:number,channel:SalesChannel,uf:string|null,origin:string){
 const months=Array.from({length:12},()=>0);
 for(const c of clients){
  if(!inScope(c,year,channel,uf,origin))continue;
  const month=Number(c.fechadoEm.slice(5,7));
  if(Number.isInteger(month)&&month>=1&&month<=12)months[month-1]++;
 }
 return months;
}
