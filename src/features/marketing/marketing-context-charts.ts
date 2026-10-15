import type { MarketingMonth } from "../../../worker/marketing-annual";

const round2=(n:number)=>Math.round(n*100)/100;
const valid=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0?v:0;

/** Total das cartas vinculadas às cirurgias do mês, pagas e pendentes.
 * Não utilizar como saída financeira ainda pendente: esse indicador inclui cartas já pagas.
 */
export function totalLiberacoesDoMes(m:Pick<MarketingMonth,"liberacoesPrevistas"|"liberacoesPagas">):number{
 return round2(valid(m.liberacoesPrevistas)+valid(m.liberacoesPagas));
}

export type SurgeryFinance = {
 received:number; pending:number; paid:number; incomingForecast:number;
 coveredProjection:number; coverageDifference:number; missingCredits:number;
 bookedCount:number; paidBookedCount:number; pendingBookedCount:number;
 maxValue:number;
};
/**
 * A comparação tem referências temporais diferentes:
 * - recebido: DATA DE PAGAMENTO da parcela no mês;
 * - previsto de entrada: vencimento futuro da parcela no mês;
 * - liberação: DATA DE CIRURGIA agendada no mês;
 * - carta já paga: situação do compromisso de cirurgia, sem presumir a data da transferência.
 * Não calcular lucro, saldo bancário nem fluxo efetivamente liquidado a partir disso.
 */
export function monthlySurgeryFinance(m:MarketingMonth):SurgeryFinance{
 const received=round2(m.recebimentos.filter(x=>x.situacao==="confirmado").reduce((n,r)=>n+valid(r.valor),0));
 const incomingForecast=round2(m.recebimentos.filter(x=>x.situacao==="previsto").reduce((n,r)=>n+valid(r.valor),0));
 const pending=round2(m.cirurgias.filter(x=>!x.pagamentoConfirmado).reduce((n,c)=>n+valid(c.valorCartaCredito),0));
 const paid=round2(m.cirurgias.filter(x=>x.pagamentoConfirmado).reduce((n,c)=>n+valid(c.valorCartaCredito),0));
 const coveredProjection=round2(received+incomingForecast);
 return {
  received,pending,paid,incomingForecast,coveredProjection,
  coverageDifference:round2(coveredProjection-pending),
  missingCredits:m.cirurgias.filter(x=>x.valorCartaCredito===null||!Number.isFinite(x.valorCartaCredito)||x.valorCartaCredito<=0).length,
  bookedCount:m.cirurgias.length,
  paidBookedCount:m.cirurgias.filter(x=>x.pagamentoConfirmado).length,
  pendingBookedCount:m.cirurgias.filter(x=>!x.pagamentoConfirmado).length,
  maxValue:Math.max(1,received,pending,paid)
 };
}
export type EligibilityBreakdown={onTrack:number;atRisk:number;total:number;atRiskPct:number};
export function monthlyEligibility(m:MarketingMonth):EligibilityBreakdown{
 const onTrack=m.solicitacoes.filter(e=>e.situacao==="no_ritmo").length;
 const atRisk=m.solicitacoes.filter(e=>e.situacao==="em_risco").length;
 const total=onTrack+atRisk;
 return {onTrack,atRisk,total,atRiskPct:total?atRisk/total*100:0};
}
