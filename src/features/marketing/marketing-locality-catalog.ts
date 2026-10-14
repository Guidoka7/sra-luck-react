import df from "./df-localidades.json";
import names from "./brazil-municipalities.json";
import centroids from "./brazil-centroids.json";
const prefixes:Record<string,string>={AC:"12",AL:"27",AM:"13",AP:"16",BA:"29",CE:"23",DF:"53",ES:"32",GO:"52",MA:"21",MG:"31",MS:"50",MT:"51",PA:"15",PB:"25",PE:"26",PI:"22",PR:"41",RJ:"33",RN:"24",RO:"11",RR:"14",RS:"43",SC:"42",SE:"28",SP:"35",TO:"17"};
export const normalizeLocality=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const regionalNames=new Map(df.localidades.map(p=>[normalizeLocality(p.nome),p]));
const aliases:Record<string,string>={"estrutural":"SCIA/Estrutural","scia":"SCIA/Estrutural","sudoeste":"Sudoeste/Octogonal","octogonal":"Sudoeste/Octogonal"};
const municipalNames=new Map(Object.entries(names).map(([id,nome])=>[`${id.slice(0,2)}:${normalizeLocality(nome)}`,id]));
export function regionalLocality(id:string){return df.localidades.find(p=>p.id===id)}
/** Exact UF/name resolution only. Brasília without a region remains unspecified. */
export function resolveLocality(uf:string,cidade:string,ibge:string){
 const name=normalizeLocality(cidade);
 if(uf==="DF"&&(!ibge||ibge==="5300108")){
  const region=regionalNames.get(normalizeLocality(aliases[name]??cidade));
  if(region)return {municipioId:region.id,municipio:region.nome,uf,latitude:region.latitude,longitude:region.longitude};
 }
 const id=ibge||municipalNames.get(`${prefixes[uf]}:${name}`)||"";
 const official=(names as Record<string,string>)[id];
 const coord=(centroids as unknown as Record<string,[number,number]>)[id];
 if(!official||id.slice(0,2)!==prefixes[uf]||normalizeLocality(official)!==name||!coord)return null;
 return {municipioId:id,municipio:official,uf,latitude:coord[0],longitude:coord[1]};
}
