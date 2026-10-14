import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resumoParcelamento, simularNovoParcelamento } from "../src/lib/financeiro/resumoParcelamento";
const ler=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf8");
const api=ler("worker/admin-parcelas.ts");
const formulario=ler("src/components/admin/cliente-drawer/FinanceiroPanel.tsx");
const hook=ler("src/components/admin/useClienteCadastro.ts");
const doc=ler("docs/REGRA-RENEGOCIACAO-CICLOS-2026-10-13.md");
describe("contrato renegociado separado do histórico",()=>{
 it("uma renegociação confirmada substitui o aviso da soma legada no resumo",()=>{
  const boletos=Array.from({length:60},(_,i)=>({numero_parcela:i+1,total_parcelas:60,status:"nao_pago",valor:534.05})) as any;
  const historico=[
   {acao:"ajustou_plano_financeiro",created_at:"2026-10-13",detalhes:{quantidade_parcelas:64,parcelas_preservadas:4,novo_parcelamento:60}},
   {acao:"renegociou_plano_financeiro",created_at:"2026-10-14",detalhes:{novo_contrato_total:60}},
  ] as any;
  expect(resumoParcelamento(boletos,historico)).toMatchObject({totalAtual:60,novoParcelamento:60,ajusteLegadoComSoma:false,atualizado:true});
 });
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
 });
 it("a API não permite a alteração de quantidade com parcelas quitadas via RPC v2",()=>{
  expect(api).toContain('if (solicitouRenegociacao) {');
  expect(api).toContain('db.rpc("renegociar_plano_financeiro_v3"');
  expect(api).toContain('db.rpc("previa_renegociacao_cliente"');
  expect(hook).toContain('renegociarParaParcelas');
 });
 it("a UI apresenta o total do NOVO contrato, sem somar os ciclos",()=>{
  expect(formulario).toContain("Novo contrato (total de parcelas)");
  expect(formulario).toContain("pagas/em conferência ficam no histórico");
  expect(formulario).not.toContain(" novas = ");
  expect(doc).toContain("não 64 e não 56");
  expect(doc).toContain("não apagar/renumerar boletos históricos");
 });
});
