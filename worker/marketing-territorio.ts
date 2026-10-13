import centroides from "./municipios-centroides.json";
import nomes from "../src/features/marketing/brazil-municipalities.json";
import { modalidadeCrm } from "./cliente-territorio";
const P:Record<string,[number,number]>=centroides as unknown as Record<string,[number,number]>;
const N:Record<string,string>=nomes;
const UF:Record<string,string>={AC:"12",AL:"27",AM:"13",AP:"16",BA:"29",CE:"23",DF:"53",ES:"32",GO:"52",MA:"21",MG:"31",MS:"50",MT:"51",PA:"15",PB:"25",PE:"26",PI:"22",PR:"41",RJ:"33",RN:"24",RO:"11",RR:"14",RS:"43",SC:"42",SE:"28",SP:"35",TO:"17"};
export type VendaTerritorial={id:string;cliente_id:string|null;nome_completo:string;data_venda:string;tipo_agendamento_crm:string|null;modalidade_venda_manual?:string|null;uf_origem:string|null;municipio_ibge:string|null};
export type ClienteTerritorial={id:string;uf_origem:string|null;municipio_ibge:string|null;modalidade_venda?:string|null;ativo?:boolean};
export function montarTerritorioVendas(ano:number,vendas:readonly VendaTerritorial[],clientes:readonly ClienteTerritorial[]){
 const clients=new Map(clientes.map(c=>[c.id,c]));
 const cities=new Map<string,{municipioId:string;municipio:string;uf:string;latitude:number;longitude:number;online:number;presencial:number}>();
 const missingUf=new Map<string,{uf:string;online:number;presencial:number}>();
 const report:{contratoId:string;cliente:string;municipio:string;uf:string;fechadoEm:string;modalidade:"online"|"presencial"}[]=[];
 let semGeolocalizacao=0,semCanal=0,consideradas=0;
 for(const v of vendas){
  const date=String(v.data_venda??"").slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number(date.slice(0,4))!==ano)continue;
  consideradas++;
  const c=v.cliente_id?clients.get(v.cliente_id):null;
  const canal=c?.modalidade_venda==="online"||c?.modalidade_venda==="presencial"
   ?c.modalidade_venda:(v.modalidade_venda_manual==="online"||v.modalidade_venda_manual==="presencial"
    ?v.modalidade_venda_manual:modalidadeCrm(v.tipo_agendamento_crm));
  if(!canal){semCanal++;continue;}
  const uf=c?.uf_origem||v.uf_origem||"";
  const id=c?.municipio_ibge||v.municipio_ibge||"";
  if(!UF[uf]){semGeolocalizacao++;continue;}
  const valid=Boolean(id&&id.startsWith(UF[uf])&&N[id]&&P[id]);
  if(valid){
   const coords=P[id];let city=cities.get(id);
   if(!city){city={municipioId:id,municipio:N[id],uf,latitude:coords[0],longitude:coords[1],online:0,presencial:0};cities.set(id,city);}
   city[canal]++;
  }else{
   // UF comprovada, cidade não informada: contabiliza a UF sem inventar um ponto urbano.
   const current=missingUf.get(uf)??{uf,online:0,presencial:0};current[canal]++;missingUf.set(uf,current);
  }
  report.push({contratoId:v.id,cliente:v.nome_completo,municipio:valid?N[id]:"",uf,fechadoEm:date,modalidade:canal});
 }
 const pontos=[...cities.values()].sort((a,b)=>a.municipioId.localeCompare(b.municipioId));
 const semCidadePorUf=[...missingUf.values()].sort((a,b)=>a.uf.localeCompare(b.uf));
 const pronto=pontos.length>0||semCidadePorUf.length>0;
 const atualizadoEm=new Date().toISOString();
 return{
  mapa:{source:"sra_luck_operacional" as const,ano,status:(pronto?"pronto":"aguardando_integracao") as "pronto"|"aguardando_integracao",
   atualizadoEm,pontos,semCidadePorUf,semGeolocalizacao,semCanal},
  relatorio:{source:"sra_luck_operacional" as const,ano,status:(consideradas>0?"pronto":"aguardando_integracao") as "pronto"|"aguardando_integracao",
   atualizadoEm,registros:report},
 };
}
