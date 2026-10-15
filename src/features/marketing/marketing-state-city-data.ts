import municipalityNames from "./brazil-municipalities.json";
import { vendasNoCanal, type SalesChannel, type SalesMapPoint } from "./marketing-sales-map-data";

export type Municipality = { municipioId: string; nome: string; uf: string };
const CODES: Record<string,string> = {
  AC:"12",AL:"27",AM:"13",AP:"16",BA:"29",CE:"23",DF:"53",ES:"32",GO:"52",MA:"21",MG:"31",
  MS:"50",MT:"51",PA:"15",PB:"25",PE:"26",PI:"22",PR:"41",RJ:"33",RN:"24",RO:"11",RR:"14",
  RS:"43",SC:"42",SE:"28",SP:"35",TO:"17",
};
const all=Object.entries(municipalityNames).map(([municipioId,nome])=>({
  municipioId, nome,
  uf: Object.entries(CODES).find(([,prefix])=>municipioId.startsWith(prefix))?.[0]??"",
})).filter(city=>city.uf);
const collator=new Intl.Collator("pt-BR",{sensitivity:"base"});
const catalogByUf=new Map(Object.keys(CODES).map(uf=>[uf,all.filter(city=>city.uf===uf).sort((a,b)=>collator.compare(a.nome,b.nome))]));
export function municipiosDoEstado(uf:string):Municipality[]{return catalogByUf.get(uf)??[]}
export function municipioPorCodigo(id:string){return all.find(m=>m.municipioId===id)}
export type CityWithSales=Municipality&{online:number;presencial:number;volume:number;temVendas:boolean};
export function cidadesOrdenadas(uf:string,pontos:SalesMapPoint[],canal:SalesChannel){
 const byCity=new Map(pontos.filter(p=>p.uf===uf).map(p=>[p.municipioId,p]));
 const localities=[...municipiosDoEstado(uf),...pontos.filter(p=>p.uf===uf&&p.municipioId.startsWith("DF-LOCAL-")).map(p=>({municipioId:p.municipioId,nome:p.municipio,uf:p.uf}))];
 const rows:CityWithSales[]=localities.map(m=>{
  const p=byCity.get(m.municipioId);
  const online=p?.online??0,presencial=p?.presencial??0;
  const volume=p?vendasNoCanal(p,canal):0;
  return {...m,online,presencial,volume,temVendas:volume>0};
 });
 const comVendas=rows.filter(p=>p.temVendas).sort((a,b)=>b.volume-a.volume||collator.compare(a.nome,b.nome));
 const semVendas=rows.filter(p=>!p.temVendas);
 return {comVendas,semVendas,total:rows.length};
}
