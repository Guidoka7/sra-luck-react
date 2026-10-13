/** Isolated, opt-in, read-only fictitious data for development and review.
 * Read-only DEMO snapshot from the isolated sra_demo_500 schema of the Junto team's database.
 * Never use in production analytics, CRM imports, finance workflows or API writes.
 * No real CPF, phone, email or customer identifiers are created.
 */
import seed from "./marketing-demo-clients.json";
import type { SalesMapPoint, SalesMapResponse, SalesChannel } from "./marketing-sales-map-data";

export type DemoClient = {
 id:string;nome:string;municipioId:string;municipio:string;uf:string;
 latitude:number;longitude:number;fechadoEm:string;modalidade:"online"|"presencial";
 situacao:"ativo"|"inadimplente"|"cancelado"|"suspenso"|"negativado"|"aguardando_financeiro";
 valorContrato:number;parcelasTotal:number;parcelasPagas:number;origem:string;
};
export const DEMO_CLIENTS:ReadonlyArray<DemoClient> = seed as DemoClient[];
export const DEMO_LABEL="AMBIENTE DE DEMONSTRAÇÃO · CLIENTES FICTÍCIAS";
export const DEMO_SOURCE="demonstracao_sintetica" as const;
export function demoAllowed(){
 if(typeof window==="undefined")return false;
 return import.meta.env.DEV || window.location.hostname==="sra-luck-react-tan.vercel.app" || /^sra-luck-react-[a-z0-9-]+-juntoapp\.vercel\.app$/i.test(window.location.hostname);
}
export function demoRequested(){
 return demoAllowed() && new URLSearchParams(window.location.search).get("demo")==="1";
}
export function demoSetUrl(enabled:boolean){
 if(typeof window==="undefined")return;
 const url=new URL(window.location.href);
 if(enabled) url.searchParams.set("demo","1"); else url.searchParams.delete("demo");
 window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
}
export function demoClientsForYear(ano:number) {return DEMO_CLIENTS.filter(x=>Number(x.fechadoEm.slice(0,4))===ano);}
export function demoSalesMap(ano:number):SalesMapResponse {
 const grouped=new Map<string,SalesMapPoint>();
 for(const c of demoClientsForYear(ano)){
  let p=grouped.get(c.municipioId);
  if(!p){p={municipioId:c.municipioId,municipio:c.municipio,uf:c.uf,latitude:c.latitude,longitude:c.longitude,online:0,presencial:0};grouped.set(c.municipioId,p)}
  p[c.modalidade]++;
 }
 return {source:DEMO_SOURCE,ano,status:"pronto",atualizadoEm:null,pontos:[...grouped.values()],semGeolocalizacao:0,semCanal:0};
}
export function demoReport(ano:number){
 return {source:DEMO_SOURCE,ano,status:"pronto" as const,atualizadoEm:null,
  registros:demoClientsForYear(ano).map(c=>({contratoId:c.id,cliente:c.nome,municipio:c.municipio,uf:c.uf,fechadoEm:c.fechadoEm,modalidade:c.modalidade}))};
}
export function demoFilteredClients({ano,canal,uf,search}:{ano?:number|null;canal?:SalesChannel;uf?:string|null;search?:string}={}){
 const term=(search??"").trim().toLocaleLowerCase("pt-BR");
 return DEMO_CLIENTS.filter(c=>(!ano||Number(c.fechadoEm.slice(0,4))===ano)&&(!uf||c.uf===uf)&&
 (!canal||canal==="ambos"||c.modalidade===canal)&&(!term||[c.nome,c.id,c.municipio,c.uf,c.situacao,c.origem].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
}
