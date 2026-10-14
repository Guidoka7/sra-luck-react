import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { simularNovoParcelamento } from "../src/lib/financeiro/resumoParcelamento";
const ler=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf8");
const api=ler("worker/admin-parcelas.ts");
const formulario=ler("src/components/admin/cliente-drawer/FinanceiroPanel.tsx");
const hook=ler("src/components/admin/useClienteCadastro.ts");
const doc=ler("docs/REGRA-RENEGOCIACAO-CICLOS-2026-10-13.md");
describe("contrato renegociado separado do histórico",()=>{
 it("4 antigas pagas + novo contrato de 60 = 1/60 a 60/60, sem 64 e sem 56",()=>{
  const anteriores=[...Array.from({length:4},()=>({status:"pago" as const})),...Array.from({length:56},()=>({status:"nao_pago" as const}))];
  expect(simularNovoParcelamento(anteriores,60)).toEqual({pagasHistoricas:4,novoTotal:60,primeiraParcela:"1/60",ultimaParcela:"60/60"});
 });
 it("limita a 240 parcelas somente no novo contrato",()=>{
  expect(simularNovoParcelamento([{status:"pago"}],240)?.novoTotal).toBe(240);
  expect(simularNovoParcelamento([],241)).toBeNull();
  expect(simularNovoParcelamento([],0)).toBeNull();
 });
 it("a API recusa o payload legado antes de qualquer gravação",()=>{
  const guard=api.indexOf('if (informouNovoParcelamento) {');
  const exec=api.indexOf('const { data, error } = usarV2');
  expect(guard).toBeGreaterThan(-1);
  expect(guard).toBeLessThan(exec);
  expect(api).toContain("p_parcelas_em_aberto: null");
  expect(api).toContain("Number(cicloAtivo.versao) > 1");
 });
 it("a renegociação usa nova RPC com ciclo distinto, nunca a v2 que soma parcelas",()=>{
  expect(api).toContain('if (solicitouRenegociacao) {');
  expect(api).toContain('db.rpc("renegociar_parcelamento_cliente"');
  expect(api).toContain('p_quantidade:renegociarParaParcelas');
  expect(api).toContain('p_parcelas_em_aberto: null');
  expect(api).toContain("if (jaTinhaPlano && quantidade !== totalAnterior && pagasOuConferencia > 0) {");
  expect(hook).toContain("chaveIdempotencia: chaveRenegociacao.current?.chave");
 });
 it("a UI apresenta o total do NOVO contrato, sem somar os ciclos",()=>{
  expect(formulario).toContain("Parcelas do contrato (total)");
  expect(formulario).toContain("pagas/em conferência ficam no histórico");
  expect(formulario).not.toContain(" novas = ");
  expect(doc).toContain("não 64 e não 56");
  expect(doc).toContain("não apagar/renumerar boletos históricos");
 });
});
