import type { MarketingMonth } from "../../../worker/marketing-annual";
import { totalLiberacoesDoMes } from "./marketing-context-charts";

export type FinanceSeries="forecast"|"received"|"releases";
export const FINANCE_SERIES:{key:FinanceSeries;label:string}[]=[
 {key:"forecast",label:"Previstos"},{key:"received",label:"Recebidos"},{key:"releases",label:"Liberações"}
];
const amount=(n:number)=>Number.isFinite(n)&&n>0?n:0;
const round=(n:number)=>Math.round(n*100)/100;
export function annualFinance(months:MarketingMonth[]){
 const rows=months.map(m=>({month:m.mes,forecast:amount(m.recebimentosPrevistos),received:amount(m.recebimentosConfirmados),releases:totalLiberacoesDoMes(m),overdue:amount(m.vencidos),eligible:m.solicitacoesPrevistas,surgeries:m.cirurgiasAgendadas,missingCredits:m.cirurgiasSemCarta}));
 const total=rows.reduce((a,m)=>({forecast:round(a.forecast+m.forecast),received:round(a.received+m.received),releases:round(a.releases+m.releases),overdue:round(a.overdue+m.overdue),eligible:a.eligible+m.eligible,surgeries:a.surgeries+m.surgeries,missingCredits:a.missingCredits+m.missingCredits}),{forecast:0,received:0,releases:0,overdue:0,eligible:0,surgeries:0,missingCredits:0});
 return {months:rows,total,hasValues:rows.some(m=>m.forecast>0||m.received>0||m.releases>0)};
}
