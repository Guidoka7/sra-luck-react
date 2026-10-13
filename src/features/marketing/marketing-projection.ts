import type { MarketingMonth } from "../../../worker/marketing-annual";
export type ReceiptStatus = "previsto" | "vencido" | "confirmado";
export type ProjectionSlice = { status:ReceiptStatus;label:string;amount:number;count:number;percentage:number };
const definitions:{status:ReceiptStatus;label:string}[]=[
 {status:"previsto",label:"A receber"},
 {status:"vencido",label:"Vencidos"},
 {status:"confirmado",label:"Recebidos"},
];
/**
 * Valores do mês com base nos próprios registros exibidos:
 * aberto por vencimento e confirmado por data de pagamento.
 * Cada parcela pertence a somente uma das três situações.
 */
export function monthlyReceiptProjection(m:MarketingMonth):{total:number;slices:ProjectionSlice[]}{
 const totals=new Map<ReceiptStatus,{amount:number;count:number}>(definitions.map(x=>[x.status,{amount:0,count:0}]));
 for(const r of m.recebimentos){
  const bucket=totals.get(r.situacao);if(!bucket)continue;
  const amount=Number(r.valor);if(!Number.isFinite(amount)||amount<0)continue;
  bucket.amount+=amount;bucket.count+=1;
 }
 const total=definitions.reduce((s,d)=>s+(totals.get(d.status)?.amount??0),0);
 return {total,slices:definitions.map(x=>{
  const v=totals.get(x.status)!;
  return {status:x.status,label:x.label,amount:Math.round(v.amount*100)/100,count:v.count,percentage:total>0?v.amount/total*100:0};
 })};
}
