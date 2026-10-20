import { regionalLocality, resolveLocality } from "./marketing-locality-catalog";
/** Public-facing aggregated sales heatmap contract.
 * No customer identities, addresses or exact personal coordinates belong in this payload.
 * Coordinates represent an official municipality or DF locality reference, never a person.
 * One contract counts once; contract kind must be established from the official sale record.
 */
export type SalesChannel = "ambos" | "online" | "presencial";
export type SalesMapPoint = {
  municipioId: string;
  municipio: string;
  uf: string;
  latitude: number;
  longitude: number;
  online: number;
  presencial: number;
};
/** Vendas com UF confirmada e município ausente; não atribuir centroide falso. */
export type SalesUnlocatedState={uf:string;online:number;presencial:number};
export type SalesMapResponse = {
  source: "sra_luck_operacional";
  tipoRegistro?: "clientes" | "contratos";
  ano: number|null;
  status: "aguardando_integracao" | "pronto";
  atualizadoEm: string | null;
  pontos: SalesMapPoint[];
  /** Opcional para compatibilidade com o endpoint atual. Só usar dados reconciliados. */
  semCidadePorUf?: SalesUnlocatedState[];
  // null means unavailable, not zero contracts.
  semGeolocalizacao: number | null;
  semCanal: number | null;
};
export const EMPTY_SALES_MAP: SalesMapResponse = {
  source: "sra_luck_operacional",
  ano: new Date().getFullYear(),
  status: "aguardando_integracao",
  atualizadoEm: null,
  pontos: [],
  semGeolocalizacao: null,
  semCanal: null,
};

const UFS = new Set(["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"]);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && typeof v === "number" && v >= 0;
export function isSalesMapResponse(value: unknown): value is SalesMapResponse {
  if (!value || typeof value !== "object") return false;
  const d=value as Record<string,unknown>;
  if ((d.source!=="sra_luck_operacional") || (d.tipoRegistro!==undefined && d.tipoRegistro!=="clientes" && d.tipoRegistro!=="contratos") || (d.ano!==null && (!Number.isInteger(d.ano) || Number(d.ano)<2020 || Number(d.ano)>2100)) || (d.status!=="pronto" && d.status!=="aguardando_integracao") ||
    !Array.isArray(d.pontos) || d.pontos.length>6000 ||
    (d.atualizadoEm!==null && typeof d.atualizadoEm!=="string") ||
    (d.semGeolocalizacao!==null && !count(d.semGeolocalizacao)) ||
    (d.semCanal!==null && !count(d.semCanal))) return false;
  if(d.semCidadePorUf!==undefined && (!Array.isArray(d.semCidadePorUf) || d.semCidadePorUf.length>27))return false;
  if (d.status==="aguardando_integracao" &&
      (d.pontos.length!==0 || (Array.isArray(d.semCidadePorUf)&&d.semCidadePorUf.length!==0))) return false;
  if(Array.isArray(d.semCidadePorUf)){
    const seen=new Set<string>();
    for(const v of d.semCidadePorUf){
      if(!v||typeof v!=="object")return false;
      const item=v as Record<string,unknown>;
      if(typeof item.uf!=="string"||!UFS.has(item.uf)||seen.has(item.uf)
         ||!count(item.online)||!count(item.presencial))return false;
      seen.add(item.uf);
    }
  }
  const ids=new Set<string>();
  return d.pontos.every((p:unknown)=>{
    if (!p || typeof p!=="object") return false;
    const x=p as Record<string,unknown>;
    if(typeof x.municipioId!=="string" || ids.has(x.municipioId))return false;
    ids.add(x.municipioId);
    const region=regionalLocality(x.municipioId);
    return (/^\d{7}$/.test(x.municipioId) || Boolean(region && x.uf==="DF" && x.municipio===region.nome && x.latitude===region.latitude && x.longitude===region.longitude)) &&
      typeof x.municipio==="string" && x.municipio.trim().length>0 &&
      typeof x.uf==="string" && UFS.has(x.uf) &&
      typeof x.latitude==="number" && Number.isFinite(x.latitude) && x.latitude>=-34 && x.latitude<=6 &&
      typeof x.longitude==="number" && Number.isFinite(x.longitude) && x.longitude>=-74.5 && x.longitude<=-34 &&
      count(x.online) && count(x.presencial);
  });
}
export function vendasNoCanal(p: SalesMapPoint, canal: SalesChannel) {
  return canal==="ambos"?p.online+p.presencial:canal==="online"?p.online:p.presencial;
}
export function resumoMapa(pontos: SalesMapPoint[], canal: SalesChannel, uf?:string|null, semCidade:SalesUnlocatedState[]=[]) {
  const visible=pontos.filter(p=>!uf || p.uf===uf);
  const unknown=semCidade.filter(p=>!uf||p.uf===uf).reduce((acc,p)=>({online:acc.online+p.online,presencial:acc.presencial+p.presencial,filtradas:acc.filtradas+(canal==="ambos"?p.online+p.presencial:p[canal]),cidades:0}),{online:0,presencial:0,filtradas:0,cidades:0});
  return visible.reduce((acc,p)=>({
    online:acc.online+p.online,
    presencial:acc.presencial+p.presencial,
    filtradas:acc.filtradas+vendasNoCanal(p,canal),
    cidades:acc.cidades+(vendasNoCanal(p,canal)>0?1:0),
  }),unknown);
}
export function heatIntensity(value:number,maxValue:number) {
  return maxValue>0 && value>0?Math.min(1,Math.sqrt(value/maxValue)):0;
}

/** Adaptador estrito entre o contrato atual do React e a visualização original.
 * Só gera marcadores com cidade/UF coerentes e referência oficial catalogada.
 * Localidades do DF têm IDs próprios, separados dos códigos IBGE. Localizações parciais contam apenas na UF, sem coordenadas falsas.
 * Nunca usa valor de carta como prova de contrato vendido.
 */
export function adaptarMapaGeograficoReal(raw:unknown,ano:number|null):SalesMapResponse|null{
 if(isSalesMapResponse(raw))return raw.ano===ano?raw:null;
 if(!raw||typeof raw!=="object")return null;
 const data=raw as Record<string,unknown>;
 if(data.ano!==ano||!Array.isArray(data.pontos)||data.pontos.length>6000||
  !data.cobertura||typeof data.cobertura!=="object")return null;
 const stateTotals=new Map<string,SalesUnlocatedState>();
 const pointTotals=new Map<string,SalesMapPoint>();
 let semCanal=0,semGeolocalizacao=0;
 for(const item of data.pontos){
  if(!item||typeof item!=="object")return null;
  const p=item as Record<string,unknown>;
  if(typeof p.uf!=="string"||!UFS.has(p.uf)||
   typeof p.cidade!=="string"||!count(p.online)||!count(p.presencial)||
   !count(p.semModalidade)||!count(p.clientes)||
   p.online+p.presencial+p.semModalidade!==p.clientes)return null;
  semCanal+=p.semModalidade;
  const id=typeof p.municipioIbge==="string"?p.municipioIbge:"";
  const locality=resolveLocality(p.uf,p.cidade,id);
  if(locality){
   if(p.online+p.presencial){
    const previous=pointTotals.get(locality.municipioId);
    pointTotals.set(locality.municipioId,{...locality,online:(previous?.online??0)+p.online,presencial:(previous?.presencial??0)+p.presencial});
   }
  }else{
   semGeolocalizacao+=p.clientes;
   const totals=stateTotals.get(p.uf)||{uf:p.uf,online:0,presencial:0};
   totals.online+=p.online;totals.presencial+=p.presencial;
   stateTotals.set(p.uf,totals);
  }
 }
 const coverage=data.cobertura as Record<string,unknown>;
 if(count(coverage.semLocalizacao))semGeolocalizacao+=coverage.semLocalizacao;
 const semCidadePorUf=[...stateTotals.values()].filter(x=>x.online+x.presencial>0);
 const points=[...pointTotals.values()];
 const pronto=points.length>0||semCidadePorUf.length>0;
 const converted:SalesMapResponse={
  source:"sra_luck_operacional",ano,
  ...(data.tipoRegistro==="clientes"||data.tipoRegistro==="contratos"?{tipoRegistro:data.tipoRegistro}:{}),
  status:pronto?"pronto":"aguardando_integracao",
  atualizadoEm:new Date().toISOString(),pontos:points,semCidadePorUf,
  semGeolocalizacao,semCanal};
 return isSalesMapResponse(converted)?converted:null;
}
