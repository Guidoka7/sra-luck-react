import { describe, expect, it } from "vitest";
import type { MarketingMonth } from "../../../worker/marketing-annual";
import { calendarDays, dailyEvents, firstRelevantDay } from "./marketing-calendar";
const m=(mes:string):MarketingMonth=>({mes,recebimentosPrevistos:0,recebimentosConfirmados:0,vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,liberacoesPrevistas:0,liberacoesPagas:0,cirurgiasSemCarta:0,recebimentos:[],solicitacoes:[],cirurgias:[]});
describe("Agenda anual do Marketing",()=>{
 it("alinha domingos e trata o fevereiro bissexto",()=>{
  const days=calendarDays(m("2028-02"));
  expect(days[0].iso).toBe("2028-01-30");
  expect(days.some(d=>d.inMonth&&d.iso==="2028-02-29")).toBe(true);
  expect(days.length%7).toBe(0);
 });
 it("separa lançamentos confirmados, previstos, vencidos, elegibilidade e cirurgia nos dias exatos",()=>{
  const month=m("2026-10");
  month.recebimentos=[
   {id:"a",clienteId:"a",cliente:"Ana",parcela:1,data:"2026-10-09",valor:400,situacao:"previsto"},
   {id:"b",clienteId:"b",cliente:"Bia",parcela:2,data:"2026-10-09",valor:200,situacao:"confirmado"},
   {id:"c",clienteId:"c",cliente:"Cris",parcela:3,data:"2026-10-09",valor:100,situacao:"vencido"}];
  month.solicitacoes=[{clienteId:"a",cliente:"Ana",data:"2026-10-09",plano:12,parcelasPagas:7,parcelasNecessarias:8,percentual:60,situacao:"no_ritmo",qualidade:"cronograma"}];
  month.cirurgias=[{agendamentoId:"AG-c",clienteId:"c",cliente:"Cris",data:"2026-10-09",status:"agendada",valorCartaCredito:12000,pagamentoConfirmado:false}];
  expect(calendarDays(month).find(d=>d.iso==="2026-10-09")).toMatchObject({receiptCount:1,receiptValue:400,confirmedCount:1,confirmedValue:200,overdueCount:1,overdueValue:100,eligibleCount:1,surgeriesCount:1});
  expect(dailyEvents(month,"2026-10-09").receipts).toHaveLength(3);
  expect(firstRelevantDay(calendarDays(month),"2026-10-01")).toBe("2026-10-09");
 });
 it("não mistura os dias do mês seguinte com o mês atual",()=>{
  const month=m("2026-11");
  month.recebimentos=[{id:"a",clienteId:"a",cliente:"Ana",parcela:1,data:"2026-12-01",valor:200,situacao:"previsto"}];
  const cells=calendarDays(month);
  expect(cells.find(d=>d.iso==="2026-12-01")).toMatchObject({inMonth:false,receiptCount:0});
 });
});