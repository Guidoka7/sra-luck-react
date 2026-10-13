/** Public-facing aggregated sales heatmap contract.
 * No customer identities, addresses or exact personal coordinates belong in this payload.
 * Coordinates MUST represent the validated municipality centre, with an IBGE code and UF.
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
  ano: number;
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
  if ((d.source!=="sra_luck_operacional") || (d.tipoRegistro!==undefined && d.tipoRegistro!=="clientes" && d.tipoRegistro!=="contratos") || !Number.isInteger(d.ano) || Number(d.ano)<2020 || Number(d.ano)>2100 || (d.status!=="pronto" && d.status!=="aguardando_integracao") ||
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
    return /^\d{7}$/.test(x.municipioId) &&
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
export function resumoMapa(pontos: SalesMapPoint[], canal: SalesChannel, uf?:string|null) {
  const visible=pontos.filter(p=>!uf || p.uf===uf);
  return visible.reduce((acc,p)=>({
    online:acc.online+p.online,
    presencial:acc.presencial+p.presencial,
    filtradas:acc.filtradas+vendasNoCanal(p,canal),
    cidades:acc.cidades+(vendasNoCanal(p,canal)>0?1:0),
  }),{online:0,presencial:0,filtradas:0,cidades:0});
}
export function heatIntensity(value:number,maxValue:number) {
  return maxValue>0 && value>0?Math.min(1,Math.sqrt(value/maxValue)):0;
}
