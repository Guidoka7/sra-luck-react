import { describe, expect, it } from "vitest";
import { DEMO_CLIENTS } from "./marketing-demo-data";
import { parcelasDemo, resumoFinanceiroDemo } from "./marketing-demo-finance";

describe("financeiro demonstrativo isolado", () => {
 const cliente = {...DEMO_CLIENTS[0],id:"DEMO-0001",fechadoEm:"2026-01-31",valorContrato:100.01,parcelasTotal:3,parcelasPagas:1};
 it("mantém centavos exatos e distribui o resíduo sem perda", () => {
  const parcelas=parcelasDemo(cliente,{},"2026-02-01");
  expect(parcelas.map(p=>p.valorCentavos)).toEqual([3334,3334,3333]);
  expect(parcelas.reduce((s,p)=>s+p.valorCentavos,0)).toBe(10001);
  expect(parcelas.map(p=>p.vencimento)).toEqual(["2026-02-28","2026-03-31","2026-04-30"]);
 });
 it("não simula recebimentos reais e permite desfazer pagamentos sem mutar seed", () => {
  const original=resumoFinanceiroDemo(cliente,{},"2026-10-09");
  expect(original.pagoCentavos).toBe(3334);
  expect(original.abertoCentavos).toBe(6667);
  const sobrescrito=resumoFinanceiroDemo(cliente,{"DEMO-0001:1":false,"DEMO-0001:3":true},"2026-10-09");
  expect(sobrescrito.pagas).toBe(1);
  expect(sobrescrito.pagoCentavos).toBe(3333);
  expect(sobrescrito.abertoCentavos+sobrescrito.pagoCentavos).toBe(10001);
  expect(cliente.parcelasPagas).toBe(1);
 });
 it("reconcilia todas as parcelas da carteira do mapa, clientes e financeiro", () => {
  expect(DEMO_CLIENTS.length).toBe(500);
  for(const c of DEMO_CLIENTS){
   const resumo=resumoFinanceiroDemo(c,{},"2026-10-09");
   expect(resumo.parcelas.length).toBe(c.parcelasTotal);
   expect(resumo.parcelas.reduce((s,p)=>s+p.valorCentavos,0)).toBe(Math.round(c.valorContrato*100));
   expect(resumo.pagoCentavos+resumo.abertoCentavos).toBe(resumo.totalCentavos);
  }
 });
});
