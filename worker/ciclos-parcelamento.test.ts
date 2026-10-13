import {describe,it,expect} from "vitest";
import fs from "node:fs";
import path from "node:path";
const root=process.cwd(), read=(p:string)=>fs.readFileSync(path.join(root,p),"utf8");
const sql=read("supabase/migration_147_ciclos_parcelamento_renegociacao.sql");
const api=read("worker/admin-parcelas.ts");
const client=read("worker/client-boletos.ts");
const financeiro=read("worker/admin-financeiro.ts");
const painel=read("src/components/admin/cliente-drawer/FinanceiroPanel.tsx");
const hook=read("src/components/admin/useClienteCadastro.ts");
const modelo=read("src/types/database.ts");
describe("Renegociação versionada 1/N — modelo e proteção de histórico",()=>{
 it("preserva UUID do boleto antigo e referências a comprovantes e recebimentos",()=>{
  expect(sql).toContain("create table if not exists public.ciclos_parcelamento");
  expect(sql).toContain("add column if not exists ciclo_parcelamento_id uuid");
  expect(sql).not.toMatch(/delete from public\.boletos/i);
  expect(sql).toContain("update public.ciclos_parcelamento set ativo=false");
  expect(sql).toContain("bloquear_alteracao_boleto_historico");
  expect(sql).toContain("trg_bloquear_alteracao_boleto_historico");
 });
 it("renegociação 4 pagas + 60 = 60 boletos NOVOS numerados 1/60..60/60",()=>{
  expect(sql).toContain("for v_i in 1..p_quantidade loop");
  expect(sql).toContain("v_novo,v_i,p_quantidade");
  expect(sql).toContain("p_quantidade,round(p_valor_parcela,2)");
  expect(sql).not.toContain("v_protegidas+p_quantidade");
 });
 it("valor da parcela enviado é final, já abatido, sem segundo desconto",()=>{
  expect(sql).toContain("valor_parcela_ja_abatido");
  expect(sql).toContain("round(p_valor_parcela,2)");
  expect(sql).not.toContain("p_valor_parcela-v_pago");
  expect(sql).not.toContain("p_valor_parcela - v_pago");
 });
 it("idempotência, trava por cliente e bloqueio de pendências/Conta Azul",()=>{
  expect(sql).toContain("where id=p_cliente_id for update");
  expect(sql).toContain("p_chave_idempotencia");
  expect(sql).toContain("return query");
  expect(sql).toContain("b.status='pendente_confirmacao'");
  expect(sql).toContain("public.conta_azul_vinculos");
  expect(sql).toContain("public.financeiro_recebimentos");
  expect(api).toContain("chaveIdempotencia");
 });
 it("não muda status ou vencimento dos boletos originais",()=>{
  expect(sql).toContain("or new.valor is distinct from old.valor");
  expect(sql).toContain("or new.data_vencimento is distinct from old.data_vencimento");
  expect(sql).toContain("trg_atribuir_ciclo_boleto_na_criacao");
  expect(sql).toContain("uniq_boleto_cliente_ciclo_numero");
 });
 it("somente o contrato ativo alimenta a área cliente e a previsão de cobrança",()=>{
  expect(client).toContain('.eq("ciclo_parcelamento_id",cicloAtivo?.id??"00000000-0000-0000-0000-000000000000")');
  expect(financeiro).toContain("function cicloEstaAtivo(");
  expect(financeiro).toContain(".filter(cicloEstaAtivo)");
  expect(financeiro).toContain("if (emPeriodo && ativo)");
  expect(sql).toContain("create or replace function public.porcentagem_pagamento");
 });
 it("contratos antigos são visualizados como somente leitura com comprovantes",()=>{
  expect(api).toContain("historicoContratos");
  expect(hook).toContain("setHistoricoContratos");
  expect(painel).toContain("Contratos anteriores");
  expect(painel).toContain("Encerrada pela renegociação");
  expect(modelo).toContain("CicloFinanceiroHistorico");
 });
});
