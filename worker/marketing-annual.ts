import { calcularPrevisaoElegibilidade } from "./eligibility-forecast";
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
export type MarketingSurgery={clienteId:string;cliente:string;data:string;status:"agendada"};
export type MarketingMonth={
 mes:string;recebimentosPrevistos:number;recebimentosConfirmados:number;vencidos:number;
 solicitacoesPrevistas:number;cirurgiasAgendadas:number;
 recebimentos:MarketingReceipt[];solicitacoes:MarketingEligibility[];cirurgias:MarketingSurgery[];
};
export type MarketingAnnualData={
 ano:number;geradoEm:string;source:"sra_luck_operacional";note:string;
 coverage:{clientes:number;boletos:number;agendamentos:number;foraDaPrevisao:number;semRegra:number;jaElegiveis:number;regraDiferente:number};
 meses:MarketingMonth[];
};
/**
 * Forecast in read-only mode. Eligibility is NOT a liberation request.
 * Surgery dates are booked appointments, NOT evidence of funds transfer.
 * Do not convert total contract price into "surgery outflow" without an approved transfer amount.
 */
export async function montarMarketingAnual(db:Database,ano:number):Promise<MarketingAnnualData> {
 const [clientes,boletos,agendamentos]=await Promise.all([
  all(db,"clientes","id,nome_completo,percentual_minimo_agendar,status_contrato,status_cirurgia,data_atingiu_percentual,liberacao_financeira_solicitada_em"),
  all(db,"boletos","id,cliente_id,numero_parcela,total_parcelas,status,valor,valor_recebido,data_vencimento,data_pagamento,suspensa"),
  all(db,"agendamentos","id,cliente_id,data_cirurgia,status,created_at")
 ]);
 const months:MarketingMonth[]=Array.from({length:12},(_,i)=>({
  mes:ano+"-"+String(i+1).padStart(2,"0"),recebimentosPrevistos:0,recebimentosConfirmados:0,
  vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,recebimentos:[],solicitacoes:[],cirurgias:[]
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
 const scheduled=new Set<string>();
 for(const a of agendamentos){
  const id=String(a.cliente_id);const c=byClient.get(id);
  if(!c||INATIVOS.has(String(c.status_contrato??"").toLowerCase())||String(c.status_cirurgia)!=="agendada")continue;
  const date=iso(a.data_cirurgia);const month=date?lookup.get(date.slice(0,7)):undefined;
  if(!date||!month||String(a.status).toLowerCase()==="cancelado")continue;
  const key=id+"/"+date;if(scheduled.has(key))continue;scheduled.add(key);
  month.cirurgias.push({clienteId:id,cliente:String(c.nome_completo??"Cliente"),data:date,status:"agendada"});
  month.cirurgiasAgendadas++;
 }
 for(const m of months){
  m.recebimentos.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.solicitacoes.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.cirurgias.sort((a,b)=>a.data.localeCompare(b.data)||a.cliente.localeCompare(b.cliente));
  m.recebimentosPrevistos=Math.round(m.recebimentosPrevistos*100)/100;
  m.recebimentosConfirmados=Math.round(m.recebimentosConfirmados*100)/100;
  m.vencidos=Math.round(m.vencidos*100)/100;
 }
 return {
  ano,geradoEm:new Date().toISOString(),source:"sra_luck_operacional",
  note:"Entradas: boletos por vencimento; solicitações: previsão de elegibilidade (não pedido real); cirurgias: agendamentos confirmados. Saída financeira requer valor de repasse validado.",
  coverage:{clientes:clientes.length,boletos:boletos.length,agendamentos:agendamentos.length,...skipped},meses:months
 };
}
