import { calcularPrevisaoElegibilidade } from "./eligibility-forecast";
import { cancellationSummary, type CancellationSummary } from "./marketing-cancellation";
import { hojeSaoPaulo } from "../src/lib/dataCivil";
import type { createServiceSupabaseClient } from "./supabase";

type Database = ReturnType<typeof createServiceSupabaseClient>;
type Row = Record<string, any>;
const PAGE_SIZE=750;
const INATIVOS=new Set(["cancelado","cancelada","suspenso","suspensa","arquivado","arquivada","negativado","negativada"]);
const iso=(v:unknown):string|null=>typeof v==="string" && /^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):null;
const numeric=(v:unknown):number=>{const n=Number(v??0);return Number.isFinite(n)&&n>0?n:0;};
async function all(db:Database,table:string,columns:string):Promise<Row[]> {
 const rows:Row[]=[];
 for(let from=0;;from+=PAGE_SIZE) {
  const {data,error}=await db.from(table).select(columns).order("id",{ascending:true}).range(from,from+PAGE_SIZE-1);
  if(error)throw new Error("Falha ao carregar "+table);
  rows.push(...(data??[]));
  if((data??[]).length<PAGE_SIZE)return rows;
 }
}
export type MarketingReceipt={id:string;clienteId:string;cliente:string;parcela:number;valor:number;data:string;situacao:"previsto"|"confirmado"|"vencido"};
export type MarketingEligibility={clienteId:string;cliente:string;data:string;plano:number;parcelasPagas:number;parcelasNecessarias:number;percentual:number;situacao:"no_ritmo"|"em_risco";qualidade:"cronograma"|"projecao"};
export type MarketingSurgery={agendamentoId:string;clienteId:string;cliente:string;data:string;status:"agendada";valorCartaCredito:number|null;pagamentoConfirmado:boolean};
export type MarketingMonth={
 mes:string;recebimentosPrevistos:number;recebimentosConfirmados:number;vencidos:number;
 solicitacoesPrevistas:number;cirurgiasAgendadas:number;liberacoesPrevistas:number;liberacoesPagas:number;cirurgiasSemCarta:number;
 recebimentos:MarketingReceipt[];solicitacoes:MarketingEligibility[];cirurgias:MarketingSurgery[];
};
export type MarketingAnnualData={
 ano:number;geradoEm:string;source:"sra_luck_operacional";note:string;
 cancelamentos:CancellationSummary;
 coverage:{clientes:number;boletos:number;agendamentos:number;foraDaPrevisao:number;semRegra:number;jaElegiveis:number;regraDiferente:number};
 meses:MarketingMonth[];
};
/**
 * Forecast in read-only mode. Eligibility is NOT a liberation request.
 * Surgery dates are booked appointments, NOT evidence of funds transfer.
 * Outgoing forecast uses the frozen surgery credit snapshot, not the current contract value;
 * it is a funding projection and does not attest to the exact transfer settled.
 */
export async function montarMarketingAnual(db:Database,ano:number):Promise<MarketingAnnualData> {
 const [clientes,boletos,agendamentos]=await Promise.all([
  all(db,"clientes","id,nome_completo,created_at,percentual_minimo_agendar,status_contrato,status_cirurgia,data_atingiu_percentual,liberacao_financeira_solicitada_em"),
  all(db,"boletos","id,cliente_id,numero_parcela,total_parcelas,status,valor,valor_recebido,data_vencimento,data_pagamento,suspensa"),
  all(db,"agendamentos","id,cliente_id,data_cirurgia,status,created_at,updated_at,cirurgia_escolhida_em,valor_contrato_comprometido,pagamento_cirurgia_confirmado_em")
 ]);
 // A consulta retorna somente transições auditadas. Não deduzimos a data de cancelamento
 // de updated_at, arquivamento ou do estado atual do cliente.
 const audit:Row[]=[];
 for(let from=0;;from+=PAGE_SIZE){
  const {data,error}=await db.from("logs_alteracoes").select("id,entidade,entidade_id,acao,detalhes,created_at").eq("entidade","clientes").eq("acao","alterou_status_contrato").order("id",{ascending:true}).range(from,from+PAGE_SIZE-1);
  if(error)throw new Error("Falha ao consultar histórico de contratos");
  audit.push(...(data??[]));
  if((data??[]).length<PAGE_SIZE)break;
 }
 const cancelamentos=cancellationSummary(clientes,audit,ano);
 const months:MarketingMonth[]=Array.from({length:12},(_,i)=>({
  mes:ano+"-"+String(i+1).padStart(2,"0"),recebimentosPrevistos:0,recebimentosConfirmados:0,
  vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,liberacoesPrevistas:0,liberacoesPagas:0,cirurgiasSemCarta:0,recebimentos:[],solicitacoes:[],cirurgias:[]
 }));
 const lookup=new Map(months.map(m=>[m.mes,m]));
 const byClient=new Map<string,Row>();
 for(const c of clientes)byClient.set(String(c.id),c);
 const bills=new Map<string,Row[]>();
 for(const b of boletos){const id=String(b.cliente_id);const curr=bills.get(id)??[];curr.push(b);bills.set(id,curr);}
 const skipped={foraDaPrevisao:0,semRegra:0,jaElegiveis:0,regraDiferente:0};
 const today=hojeSaoPaulo();
 for(const c of clientes){
  const id=String(c.id);const nome=String(c.nome_completo??"Cliente");
  const rows=bills.get(id)??[];
  const excluded=INATIVOS.has(String(c.status_contrato??"").toLowerCase());
  for(const b of rows){
   const paid=String(b.status)==="pago";
   const date=iso(paid?b.data_pagamento:b.data_vencimento);
   const month=date?lookup.get(date.slice(0,7)):undefined;
   if(!month||(!paid&&(Boolean(b.suspensa)||excluded)))continue;
   const situacao:MarketingReceipt["situacao"]=paid?"confirmado":date!<today?"vencido":"previsto";
   const money=numeric(paid?(b.valor_recebido??b.valor):b.valor);
   month.recebimentos.push({id:String(b.id),clienteId:id,cliente:nome,parcela:Number(b.numero_parcela??0),valor:money,data:date!,situacao});
   if(paid)month.recebimentosConfirmados+=money;
   else if(situacao==="previsto")month.recebimentosPrevistos+=money;
   else month.vencidos+=money;
  }
  if(excluded){skipped.foraDaPrevisao++;continue;}
  const result=calcularPrevisaoElegibilidade(rows,c.data_atingiu_percentual);
  if(result.percentual===null||result.parcelasNecessarias===null){skipped.semRegra++;continue;}
  if(c.percentual_minimo_agendar!==null&&c.percentual_minimo_agendar!==undefined&&Number(c.percentual_minimo_agendar)!==result.percentual){
   skipped.regraDiferente++;continue; // custom rule needs a separate, validated date projection
  }
  if(result.atingida){skipped.jaElegiveis++;continue;}
  if(c.liberacao_financeira_solicitada_em)continue;
  const month=result.data?lookup.get(result.data.slice(0,7)):undefined;
  if(!month)continue;
  const hasOverdue=rows.some(b=>String(b.status)!=="pago"&&!b.suspensa&&Boolean(iso(b.data_vencimento)&&iso(b.data_vencimento)!<today));
  month.solicitacoes.push({
   clienteId:id,cliente:nome,data:result.data!,plano:result.totalParcelas,
   parcelasPagas:result.parcelasPagas,parcelasNecessarias:result.parcelasNecessarias,
   percentual:result.percentual,situacao:hasOverdue?"em_risco":"no_ritmo",
   qualidade:result.fonte==="projecao"?"projecao":"cronograma"
  });
  month.solicitacoesPrevistas++;
 }
 // Mesma prioridade da RPC agenda_comprometimento_mes (migration_070):
 // uma reserva cirurgica vigente por cliente; a mais recente prevalece.
 // Clientes com cirurgia realizada continuam no historico daquele mes, mas
 // pagamentos ja confirmados NAO integram saídas futuras previstas.
 const latest=new Map<string,Row>();
 for(const a of agendamentos){
  const id=String(a.cliente_id);const client=byClient.get(id);
  if(!client||INATIVOS.has(String(client.status_contrato??"").toLowerCase()))continue;
  if(!["agendada","realizada"].includes(String(client.status_cirurgia??"").toLowerCase()))continue;
  if(!["confirmado","realizado"].includes(String(a.status??"").toLowerCase())||!iso(a.data_cirurgia))continue;
  const prev=latest.get(id);
  const rank=(v:Row)=>String(v.cirurgia_escolhida_em??v.updated_at??v.created_at??"");
  if(!prev||rank(a)>rank(prev)||(rank(a)===rank(prev)&&String(a.id)>String(prev.id)))latest.set(id,a);
 }
 for(const [clienteId,a] of latest){
  const c=byClient.get(clienteId)!;
  const date=iso(a.data_cirurgia)!;
  const month=lookup.get(date.slice(0,7));
  if(!month)continue;
  const raw=a.valor_contrato_comprometido;
  const credit=raw===null||raw===undefined||raw===""||!Number.isFinite(Number(raw))||Number(raw)<=0?null:Number(raw);
  const paid=Boolean(a.pagamento_cirurgia_confirmado_em);
  month.cirurgias.push({agendamentoId:String(a.id),clienteId,cliente:String(c.nome_completo??"Cliente"),data:date,status:"agendada",valorCartaCredito:credit,pagamentoConfirmado:paid});
  month.cirurgiasAgendadas++;
  if(credit===null)month.cirurgiasSemCarta++;
  else if(paid)month.liberacoesPagas+=credit;
  else month.liberacoesPrevistas+=credit;
 }
 for(const m of months){
  m.recebimentos.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.solicitacoes.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.cirurgias.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.recebimentosPrevistos=Math.round(m.recebimentosPrevistos*100)/100;
  m.recebimentosConfirmados=Math.round(m.recebimentosConfirmados*100)/100;
  m.vencidos=Math.round(m.vencidos*100)/100;
  m.liberacoesPrevistas=Math.round(m.liberacoesPrevistas*100)/100;
  m.liberacoesPagas=Math.round(m.liberacoesPagas*100)/100;
 }
 return {
  ano,geradoEm:new Date().toISOString(),source:"sra_luck_operacional",cancelamentos,
  note:"Entradas: boletos em aberto por vencimento. Liberações previstas: cartas de crédito comprometidas em cirurgias agendadas, excluindo pagamento cirúrgico já confirmado; valor definitivo de repasse deve ser conciliado pelo financeiro. Elegibilidade não significa solicitação.",
  coverage:{clientes:clientes.length,boletos:boletos.length,agendamentos:agendamentos.length,...skipped},meses:months
 };
}
