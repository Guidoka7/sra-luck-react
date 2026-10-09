/** REPOSITORY-LOCAL SYNTHETIC DATA — never Supabase/CRM; never bill or notify.
 * The source is deterministic, immutable and visibly marked DEMO everywhere.
 * Cities are real IBGE municipalities; people, contracts and payments are entirely fictitious.
 */
import demoCities from "./demo-cities.json";
import type { SalesMapPoint, SalesMapResponse } from "./marketing-sales-map-data";

export type DemoStatus = "ativo"|"suspenso"|"negativado"|"cancelado"|"quitado"|"em_atraso"|"aguardando_cadastro"|"em_liberacao";
export type DemoCliente={
  id:string; contratoId:string; cliente:string; municipioId:string;municipio:string;uf:string;latitude:number;longitude:number;
  anoFechamento:number;fechadoEm:string;modalidade:"online"|"presencial";status:DemoStatus;
  origem:string;campanha:string;vendedora:string;sdr:string;
  valorContrato:number;parcelasTotais:number;parcelasPagas:number;valorParcela:number;valorRecebido:number;saldoContratual:number;
  demo:true;
};
type DemoCity={municipioId:string;municipio:string;latitude:number;longitude:number;uf:string};
const geo=demoCities as Record<string,DemoCity[]>;
/* At least three records in every UF, with varying market concentration. */
const DISTRIBUICAO:Record<string,number>={
 SP:24,MG:16,DF:14,RJ:13,GO:12,BA:9,PR:8,PE:7,RS:6,SC:6,CE:6,ES:5,PA:4,AM:4,
 AC:3,AL:3,AP:3,MA:3,MS:3,MT:3,PB:3,PI:3,RN:3,RO:3,RR:3,SE:3,TO:3
};
const STATUS:DemoStatus[]=["ativo","em_atraso","suspenso","quitado","cancelado","negativado","em_liberacao","aguardando_cadastro"];
const ORIGENS=["Instagram","Google","Indicação","WhatsApp","Site"];
const CAMPANHAS=["Institucional","Planejamento","Indicação","Busca orgânica","Campanha sazonal"];
const VENDEDORES=["Equipe Comercial A (DEMO)","Equipe Comercial B (DEMO)","Equipe Comercial C (DEMO)"];
const SDR=["SDR A (DEMO)","SDR B (DEMO)"];
const rodada=(n:number)=>Math.round(n*100)/100;
const created:DemoCliente[]=[];let seq=0;
Object.keys(geo).forEach((uf,idx)=>{
 const cities=geo[uf],q=DISTRIBUICAO[uf]??3;
 for(let i=0;i<q;i++){
  const n=++seq;
  const city=cities[i===0?0:(i*7+Math.floor(i/2))%cities.length];
  const anoFechamento=i===0?2026:2022+((idx+i*3)%5);
  const month=1+((i*3+idx)%9),day=1+((idx+i*7)%8);
  const modalidade=(idx+i)%2===0?"online":"presencial";
  const status=STATUS[(idx*3+i)%STATUS.length];
  const parcelasTotais=[12,18,24,36,48,60,72][(idx+i)%7];
  const valorContrato=8000+((idx*13+i*19)%83)*475;
  const valorParcela=rodada(valorContrato/parcelasTotais);
  const pagoRatio:Record<DemoStatus,number>={
   ativo:.38,suspenso:.23,negativado:.10,cancelado:.16,quitado:1,
   em_atraso:.31,aguardando_cadastro:0,em_liberacao:.73
  };
  const parcelasPagas=Math.min(parcelasTotais,Math.round(parcelasTotais*pagoRatio[status]));
  const valorRecebido=parcelasPagas===parcelasTotais?valorContrato:rodada(valorParcela*parcelasPagas);
  created.push({
   id:`DEMO-CLI-${String(n).padStart(4,"0")}`,
   contratoId:`DEMO-CT-${String(n).padStart(4,"0")}`,
   cliente:`Cliente fictícia ${String(n).padStart(3,"0")}`,
   municipioId:city.municipioId,municipio:city.municipio,uf,
   latitude:city.latitude,longitude:city.longitude,
   anoFechamento,fechadoEm:`${anoFechamento}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`,
   modalidade,status,
   origem:ORIGENS[(idx+i)%ORIGENS.length],campanha:CAMPANHAS[(idx*2+i)%CAMPANHAS.length],
   vendedora:VENDEDORES[(idx+i)%VENDEDORES.length],sdr:SDR[(idx+i)%2],
   valorContrato,parcelasTotais,parcelasPagas,valorParcela,valorRecebido,
   saldoContratual:rodada(Math.max(0,valorContrato-valorRecebido)),demo:true
  });
 }
});
export const DEMO_CLIENTES:ReadonlyArray<Readonly<DemoCliente>>=Object.freeze(created.map(x=>Object.freeze(x)));
export const DEMO_TOTAL=DEMO_CLIENTES.length;
export function demoClientesAno(year:number){return DEMO_CLIENTES.filter(r=>r.anoFechamento===year);}
export function demoMapForYear(year:number):SalesMapResponse {
 const byId=new Map<string,SalesMapPoint>();
 for(const r of demoClientesAno(year)){
  const item=byId.get(r.municipioId)??{municipioId:r.municipioId,municipio:r.municipio,uf:r.uf,latitude:r.latitude,longitude:r.longitude,online:0,presencial:0};
  item[r.modalidade]++;
  byId.set(r.municipioId,item);
 }
 return {source:"demonstracao",ano:year,status:"pronto",atualizadoEm:null,
  pontos:[...byId.values()],semGeolocalizacao:0,semCanal:0};
}
export function resumoDemo(){
 const total=DEMO_TOTAL;
 const byStatus=Object.fromEntries(STATUS.map(s=>[s,DEMO_CLIENTES.filter(c=>c.status===s).length])) as Record<DemoStatus,number>;
 const contratados=DEMO_CLIENTES.reduce((n,c)=>n+c.valorContrato,0);
 const recebidos=DEMO_CLIENTES.reduce((n,c)=>n+c.valorRecebido,0);
 const emAberto=DEMO_CLIENTES.reduce((n,c)=>n+c.saldoContratual,0);
 return {total,byStatus,contratados,recebidos,emAberto,online:DEMO_CLIENTES.filter(c=>c.modalidade==="online").length,presencial:DEMO_CLIENTES.filter(c=>c.modalidade==="presencial").length,
  estados:new Set(DEMO_CLIENTES.map(c=>c.uf)).size,cidades:new Set(DEMO_CLIENTES.map(c=>c.municipioId)).size};
}
