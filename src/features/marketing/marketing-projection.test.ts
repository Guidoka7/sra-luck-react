import { describe,it,expect } from "vitest";
import type { MarketingMonth } from "../../../worker/marketing-annual";
import { monthlyReceiptProjection } from "./marketing-projection";
function empty():MarketingMonth{return {mes:"2026-09",recebimentosPrevistos:0,recebimentosConfirmados:0,vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,liberacoesPrevistas:0,liberacoesPagas:0,cirurgiasSemCarta:0,recebimentos:[],solicitacoes:[],cirurgias:[]};}
describe("projeção financeira do mês",()=>{
 it("separa vencidos, recebidos e a receber pelo valor real da parcela, sem confundir com quantidades",()=>{
  const m=empty();m.recebimentos=[
    {id:"a",clienteId:"1",cliente:"A",parcela:1,valor:100,data:"2026-09-15",situacao:"previsto"},
    {id:"b",clienteId:"2",cliente:"B",parcela:1,valor:400,data:"2026-09-15",situacao:"vencido"},
    {id:"c",clienteId:"3",cliente:"C",parcela:1,valor:500,data:"2026-09-12",situacao:"confirmado"},
    {id:"d",clienteId:"4",cliente:"D",parcela:1,valor:100,data:"2026-09-20",situacao:"confirmado"}
  ];
  const p=monthlyReceiptProjection(m);
  expect(p.total).toBe(1100);
  expect(p.slices).toMatchObject([{status:"previsto",amount:100,count:1},{status:"vencido",amount:400,count:1},{status:"confirmado",amount:600,count:2}]);
  expect(p.slices.reduce((sum,s)=>sum+s.percentage,0)).toBeCloseTo(100);
 });
 it("lida com ausência de parcelas sem dividir por zero",()=>{
  const p=monthlyReceiptProjection(empty());
  expect(p.total).toBe(0);
  expect(p.slices.every(x=>x.percentage===0)).toBe(true);
 });
 it("ignora montantes inválidos, mantendo previsibilidade do gráfico",()=>{
  const m=empty();m.recebimentos=[{id:"a",clienteId:"1",cliente:"A",parcela:1,valor:-20,data:"2026-09-15",situacao:"vencido"}];
  expect(monthlyReceiptProjection(m).total).toBe(0);
 });
});
