/**
 * DEMONSTRAÇÃO ISOLADA. Nenhum registro produzido aqui é cliente real,
 * venda do CRM, pagamento bancário ou linha persistida no Supabase.
 * 189 contratos/clientes determinísticos: 7 por UF, incluindo o DF.
 * Não contém CPF, e-mail, telefone ou endereço pessoais.
 */
import locations from "./demo-locations.json";
import type { SalesMapPoint, SalesMapResponse, SalesChannel } from "../marketing/marketing-sales-map-data";
type Location={municipioId:string;nome:string;latitude:number;longitude:number};
export type DemoClient={
 id:string; nome:string; marcador:"FICTICIO"; municipioId:string;municipio:string;uf:string;
 latitude:number;longitude:number;contratoId:string;dataFechamento:string;canal:"online"|"presencial";
 etapa:"venda_fechada"|"cadastro_pendente"|"financeiro"|"agenda"|"concluido";
 statusContrato:"ativo"|"cancelado"|"suspenso"|"negativado";
 valorContrato:number;parcelasTotal:number;parcelasPagas:number;valorParcela:number;
 vencidas:number; statusFinanceiro:"em_dia"|"em_atraso"|"quitado"|"aguardando";
 origem:"Instagram"|"Google"|"Indicação"|"WhatsApp"|"Presencial"|"Campanha";
 consultora:string; procedimento:string;
};
const ufs=Object.keys(locations) as (keyof typeof locations)[];
const ORIGENS:DemoClient["origem"][]=["Instagram","Google","Indicação","WhatsApp","Presencial","Campanha"];
const ETAPAS:DemoClient["etapa"][]=["venda_fechada","cadastro_pendente","financeiro","agenda","concluido"];
const PROCEDIMENTOS=["Mamoplastia","Lipoaspiração","Abdominoplastia","Rinoplastia","Blefaroplastia","Prótese mamária"];
const VENDEDORES=["Vendedora Demo A","Vendedora Demo B","Vendedora Demo C","Vendedora Demo D"];
function customerFor(uf: keyof typeof locations,ui:number,entry:number):DemoClient{
 const idx=ui*7+entry+1;
 const cities=locations[uf] as Location[];
 const city=cities[(entry+ui)%cities.length];
 const ano=entry<3?2026:2022+((entry+ui)%4);
 const month=1+((idx*7)%12);const day=1+((idx*13)%27);
 const status:DemoClient["statusContrato"]=idx%13===0?"cancelado":idx%11===0?"negativado":idx%9===0?"suspenso":"ativo";
 const etapa=ETAPAS[(idx+ui)%ETAPAS.length];
 const parcelasTotal=[12,24,36,48,60,72][idx%6];
 const parcelasPagas=idx%10===0?parcelasTotal:Math.min(parcelasTotal,Math.floor((idx*7)%parcelasTotal));
 const valorContrato=14000+((idx*1373)%49000);
 const vencidas=status==="negativado"?2+(idx%4):status==="suspenso"?1:idx%6===0?1:0;
 const financeiro:DemoClient["statusFinanceiro"]=parcelasPagas===parcelasTotal?"quitado":vencidas>0?"em_atraso":etapa==="cadastro_pendente"?"aguardando":"em_dia";
 return {
  id:`DEMO-CLIENTE-${String(idx).padStart(3,"0")}`,
  nome:`Cliente Fictícia ${String(idx).padStart(3,"0")}`,
  marcador:"FICTICIO",municipioId:city.municipioId,municipio:city.nome,uf,
  latitude:city.latitude,longitude:city.longitude,
  contratoId:`DEMO-CONTRATO-${String(idx).padStart(3,"0")}`,
  dataFechamento:`${ano}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`,
  canal:idx%3===0?"presencial":"online",
  etapa,statusContrato,valorContrato,parcelasTotal,parcelasPagas,
  valorParcela:Math.round((valorContrato/parcelasTotal)*100)/100,
  vencidas,statusFinanceiro:financeiro,origem:ORIGENS[(idx+ui)%ORIGENS.length],
  consultora:VENDEDORES[idx%VENDEDORES.length],procedimento:PROCEDIMENTOS[idx%PROCEDIMENTOS.length],
 };
}
export const DEMO_CLIENTS:ReadonlyArray<DemoClient>=Object.freeze(ufs.flatMap((uf,ui)=>
 Array.from({length:7},(_,entry)=>customerFor(uf,ui,entry))));
export const DEMO_MODE_STORAGE="sra-luck-marketing-demo-v1";
export function demoMap(ano:number):SalesMapResponse{
 const rows=DEMO_CLIENTS.filter(c=>Number(c.dataFechamento.slice(0,4))===ano);
 const grouped=new Map<string,SalesMapPoint>();
 for(const c of rows){
  const point=grouped.get(c.municipioId)??{municipioId:c.municipioId,municipio:c.municipio,uf:c.uf,latitude:c.latitude,longitude:c.longitude,online:0,presencial:0};
  point[c.canal]++;
  grouped.set(c.municipioId,point);
 }
 return {source:"sra_luck_operacional",ano,status:"pronto",atualizadoEm:null,pontos:[...grouped.values()],semGeolocalizacao:0,semCanal:0};
}
export function demoReport(ano:number){
 return {source:"sra_luck_operacional" as const,ano,status:"pronto" as const,atualizadoEm:null,
  registros:DEMO_CLIENTS.filter(c=>Number(c.dataFechamento.slice(0,4))===ano).map(c=>({
    contratoId:c.contratoId,cliente:c.nome,municipio:c.municipio,uf:c.uf,fechadoEm:c.dataFechamento,modalidade:c.canal,
  }))};
}
export function demoStats(customers:ReadonlyArray<DemoClient>=DEMO_CLIENTS){
 return customers.reduce((a,c)=>({
  clientes:a.clientes+1,valor:a.valor+c.valorContrato,online:a.online+(c.canal==="online"?1:0),
  presencial:a.presencial+(c.canal==="presencial"?1:0),
  ativos:a.ativos+(c.statusContrato==="ativo"?1:0),
  cancelados:a.cancelados+(c.statusContrato==="cancelado"?1:0),
  suspensos:a.suspensos+(c.statusContrato==="suspenso"?1:0),
  negativados:a.negativados+(c.statusContrato==="negativado"?1:0),
  pagos:a.pagos+c.parcelasPagas,
  vencidas:a.vencidas+c.vencidas,
 }),{clientes:0,valor:0,online:0,presencial:0,ativos:0,cancelados:0,suspensos:0,negativados:0,pagos:0,vencidas:0});
}
export function filterDemo(customers:ReadonlyArray<DemoClient>,ano:number,canal:SalesChannel,uf?:string|null){
 return customers.filter(c=>Number(c.dataFechamento.slice(0,4))===ano&&(canal==="ambos"||c.canal===canal)&&(!uf||c.uf===uf));
}
