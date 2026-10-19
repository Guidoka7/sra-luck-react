import { describe, expect, it } from "vitest";
import type { MarketingMonth } from "../../../worker/marketing-annual";
import { annualFinance } from "./marketing-annual-finance";
const month=(patch:Partial<MarketingMonth>={}):MarketingMonth=>({mes:"2026-01",recebimentosPrevistos:0,recebimentosConfirmados:0,vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,liberacoesPrevistas:0,liberacoesPagas:0,cirurgiasSemCarta:0,recebimentos:[],solicitacoes:[],cirurgias:[],...patch});
describe("comparativo financeiro anual",()=>{
 it("separa parcelas a vencer e vencidas dos valores efetivamente recebidos",()=>{
  const result=annualFinance([month({recebimentosPrevistos:100,recebimentosConfirmados:30,vencidos:40}),month({mes:"2026-02",recebimentosPrevistos:50,recebimentosConfirmados:20})]);
  expect(result.total).toMatchObject({forecast:150,received:50,overdue:40});
  expect(result.months[0]).toMatchObject({forecast:100,received:30,overdue:40});
 });
 it("inclui cartas pagas e pendentes sem inventar valor para cirurgias sem carta",()=>{
  const result=annualFinance([month({liberacoesPrevistas:1500,liberacoesPagas:500,cirurgiasSemCarta:1,cirurgiasAgendadas:3,solicitacoesPrevistas:4})]);
  expect(result.total).toMatchObject({releases:2000,missingCredits:1,surgeries:3,eligible:4});
 });
 it("mantém zero como zero e não produz barras NaN com base vazia",()=>{
  expect(annualFinance([month()])).toMatchObject({hasValues:false,total:{forecast:0,received:0,releases:0}});
  expect(annualFinance([month({recebimentosPrevistos:NaN,recebimentosConfirmados:Infinity,liberacoesPrevistas:-1})]).hasValues).toBe(false);
 });
 it("soma centavos sem resíduos de ponto flutuante",()=>{
  expect(annualFinance([month({recebimentosConfirmados:.1}),month({recebimentosConfirmados:.2})]).total.received).toBe(.3);
 });
});
