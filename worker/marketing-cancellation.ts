export type CancellationPerson = {
 id:string;nome:string;cadastro:string;status:"ativo"|"cancelado";
 cancelamentoComprovadoEm:string|null;
};
export type CancellationCohort = {
 referencia:string;ativos:number;cancelados:number;total:number;taxa:number|null;
 pessoas:CancellationPerson[];
 cancelamentosComData:{clienteId:string;cliente:string;data:string}[];
 canceladosSemData:number;
};
export type CancellationSummary = {
 ano:CancellationCohort;
 meses:CancellationCohort[];
 status:"coorte_atual";
 nota:string;
};
type Row=Record<string,unknown>;
const civilBR=(v:unknown):string|null=>{
 if(typeof v!=="string"||!/^\\d{4}-\\d{2}-\\d{2}/.test(v))return null;
 if(/^\\d{4}-\\d{2}-\\d{2}$/.test(v))return v;
 const date=new Date(v);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 const fields=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return fields.year+"-"+fields.month+"-"+fields.day;
};
const normal=(v:unknown)=>String(v??"").trim().toLocaleLowerCase("pt-BR");
const percent=(part:number,total:number)=>total>0?Math.round(part/total*10000)/100:null;
/**
 * Taxa por safra (data de CADASTRO), usando STATUS ATUAL.
 * Não apresentar como eventos de cancelamento ocorridos no mês.
 * Eventos de cancelamento separados somente quando auditados com destino explícito "cancelado".
 */
export function cancellationSummary(clientes:Row[],audit:Row[],ano:number):CancellationSummary{
 const keys=Array.from({length:12},(_,i)=>ano+"-"+String(i+1).padStart(2,"0"));
 const byId=new Map<string,{name:string;current:string}>();
 const eventByClient=new Map<string,string[]>();
 for(const c of clientes){
  const id=String(c.id??"");
  if(!id)continue;
  byId.set(id,{name:String(c.nome_completo??"Cliente"),current:normal(c.status_contrato)});
 }
 for(const e of audit){
  if(normal(e.entidade)!=="clientes"||normal(e.acao)!=="alterou_status_contrato")continue;
  const d=e.detalhes;
  if(!d||typeof d!=="object"||Array.isArray(d))continue;
  const details=d as Record<string,unknown>;
  if(!["cancelado","cancelada"].includes(normal(details.para)))continue;
  if(normal(details.de)==="cancelado"||normal(details.de)==="cancelada")continue;
  const id=String(e.entidade_id??"");
  const date=civilBR(e.created_at);
  if(!id||!date||!byId.has(id))continue;
  const dates=eventByClient.get(id)??[];
  dates.push(date);
  eventByClient.set(id,dates);
 }
 for(const dates of eventByClient.values())dates.sort();
 function bucket(ref:string):CancellationCohort{
  const people:CancellationPerson[]=[];
  const verified:{clienteId:string;cliente:string;data:string}[]=[];
  for(const c of clientes){
   const id=String(c.id??"");const status=normal(c.status_contrato);
   const created=civilBR(c.created_at);
   if(!created||!(status==="ativo"||status==="cancelado"||status==="cancelada"))continue;
   if(!created.startsWith(ref))continue;
   const date=eventByClient.get(id)?.at(-1)??null;
   people.push({id,nome:String(c.nome_completo??"Cliente"),cadastro:created,status:status==="ativo"?"ativo":"cancelado",cancelamentoComprovadoEm:date});
  }
  for(const [id,dates] of eventByClient){
   const found=dates.find(d=>d.startsWith(ref));
   if(found)verified.push({clienteId:id,cliente:byId.get(id)!.name,data:found});
  }
  const ativos=people.filter(p=>p.status==="ativo").length;
  const cancelados=people.filter(p=>p.status==="cancelado").length;
  const total=ativos+cancelados;
  people.sort((a,b)=>a.cadastro.localeCompare(b.cadastro)||a.nome.localeCompare(b.nome));
  verified.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  return {referencia:ref,ativos,cancelados,total,taxa:percent(cancelados,total),pessoas:people,cancelamentosComData:verified,canceladosSemData:people.filter(p=>p.status==="cancelado"&&!p.cancelamentoComprovadoEm).length};
 }
 const meses=keys.map(bucket);
 const year=bucket(String(ano));
 return {ano:year,meses,status:"coorte_atual",nota:"Taxa: contratos cadastrados no período que hoje estão cancelados / (contratos cadastrados no período hoje ativos + cancelados). Não equivale à taxa de cancelamentos ocorridos naquele mês ou ano. Eventos com data só aparecem quando a transição para cancelado foi registrada explicitamente no histórico."};
}
