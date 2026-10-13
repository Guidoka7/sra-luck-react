import type { SalesChannel, SalesMapPoint } from "./marketing-sales-map-data";
import { vendasNoCanal } from "./marketing-sales-map-data";

export type TerritorialLayer = "clientes" | "contratos" | "leads" | "investimento";
export type TerritorialView = "cidades" | "evolucao" | "origens";
export type RankedCity = SalesMapPoint & { contratos: number };
const collator = new Intl.Collator("pt-BR", { sensitivity:"base" });

export function rankingTerritorialCities(points:readonly SalesMapPoint[],channel:SalesChannel,uf:string|null){
 return points.filter(p=>(!uf||p.uf===uf)&&vendasNoCanal(p,channel)>0)
  .map(p=>({...p,contratos:vendasNoCanal(p,channel)}))
  .sort((a,b)=>b.contratos-a.contratos||collator.compare(a.municipio,b.municipio)||collator.compare(a.uf,b.uf));
}
