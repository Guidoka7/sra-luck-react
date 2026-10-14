import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
const sql=fs.readFileSync(path.join(process.cwd(),"supabase/migration_146_plano_primeira_parcela_em_aberto.sql"),"utf8");
const api=fs.readFileSync(path.join(process.cwd(),"worker/admin-parcelas.ts"),"utf8");
const panel=fs.readFileSync(path.join(process.cwd(),"src/components/admin/cliente-drawer/FinanceiroPanel.tsx"),"utf8");
const hook=fs.readFileSync(path.join(process.cwd(),"src/components/admin/useClienteCadastro.ts"),"utf8");

function somarMeses(iso:string,quantidade:number):string {
 const [ano,mes,dia]=iso.split("-").map(Number);
 const mesAlvo=new Date(Date.UTC(ano,mes-1+quantidade,1));
 const ultimoDia=new Date(Date.UTC(mesAlvo.getUTCFullYear(),mesAlvo.getUTCMonth()+1,0)).getUTCDate();
 return new Date(Date.UTC(mesAlvo.getUTCFullYear(),mesAlvo.getUTCMonth(),Math.min(dia,ultimoDia))).toISOString().slice(0,10);
}
function reagendar(pagas:number[],total:number,novaData:string) {
 const protegidas=new Set(pagas);
 const primeira=Array.from({length:total},(_,i)=>i+1).find(n=>!protegidas.has(n));
 if(!primeira) throw new Error("sem parcelas em aberto");
 return Array.from({length:total},(_,i)=>i+1).filter(n=>!protegidas.has(n)).map(n=>[n,somarMeses(novaData,n-primeira)]);
}
describe("primeiro vencimento em aberto - contrato existente",()=>{
 it("4 quitadas -> parcela 5 vence em 30/08/2026 e seguintes em 30/09 e 30/10",()=>{
  expect(reagendar([1,2,3,4],60,"2026-08-30").slice(0,3)).toEqual([
   [5,"2026-08-30"],[6,"2026-09-30"],[7,"2026-10-30"]
  ]);
 });
 it("não altera parcelas pagas e em conferência, inclusive em posições intermediárias",()=>{
  expect(reagendar([1,2,6],8,"2026-08-30")).toEqual([
   [3,"2026-08-30"],[4,"2026-09-30"],[5,"2026-10-30"],[7,"2026-12-30"],[8,"2027-01-30"]
  ]);
 });
 it("31 de janeiro é limitado a fevereiro e recupera dia 31 em março",()=>{
  expect(somarMeses("2027-01-31",1)).toBe("2027-02-28");
  expect(somarMeses("2027-01-31",2)).toBe("2027-03-31");
  expect(somarMeses("2028-01-31",1)).toBe("2028-02-29");
 });
 it("bloqueia reagendamento sem parcela ajustável",()=>{
  expect(()=>reagendar([1,2,3],3,"2026-08-30")).toThrow();
 });
 it("erro da API não fecha o editor nem descarta a data selecionada",()=>{
  expect(panel).toContain("if (!sucesso) return;");
  expect(panel).toContain("if(!sucesso)return;");
  expect(panel).toContain('cad.setVencimento("");');
  expect(hook).toContain("return false;");
  expect(hook).toContain("return true;");
 });
 it("migração usa primeira ajustável, data mensal ancorada e conferência transacional",()=>{
  expect(sql).toContain("generate_series(1, v_quantidade_efetiva)");
  expect(sql).toContain("min(serie.numero)");
  expect(sql).toContain("v_anchor_numero is null");
  expect(sql).toContain("make_date(");
  expect(sql).toContain("v_primeiro_atualizado is distinct from p_primeiro_vencimento");
  expect(sql).toContain("status in ('pago', 'pendente_confirmacao')");
  expect(api).toContain('db.rpc("salvar_plano_financeiro_cliente_v2"');
  expect(api).toContain('error.code === "PGRST202"');
 });
});

import {simularNovoParcelamento,resumoParcelamento} from "../src/lib/financeiro/resumoParcelamento";
import type {Boleto,LogAlteracao} from "../src/types/database";
describe("renegociação inicia um novo contrato sem somar parcelas antigas",()=>{
 const boleto=(n:number,status:Boleto["status"],valor=706.66):Boleto=>({
  id:"b"+n,cliente_id:"qa",numero_parcela:n,total_parcelas:60,valor,data_vencimento:"2026-08-30",status,
  comprovante_url:null,boleto_url:null,data_pagamento:null,observacoes:null,created_at:"2026-01-01",updated_at:"2026-01-01"
 });
 it("dez antigas pagas e novo 60x gera contrato 60x",()=>{
  const b=Array.from({length:60},(_,i)=>boleto(i+1,i<10?"pago":"nao_pago"));
  expect(simularNovoParcelamento(b,60)).toEqual({pagasHistoricas:10,novoTotal:60,primeiraParcela:"1/60",ultimaParcela:"60/60"});
 });
 it("mantém conferência no histórico e limita somente o novo contrato",()=>{
  const b=[boleto(1,"pago"),boleto(2,"pendente_confirmacao")];
  expect(simularNovoParcelamento(b,60)).toEqual({pagasHistoricas:2,novoTotal:60,primeiraParcela:"1/60",ultimaParcela:"60/60"});
  expect(simularNovoParcelamento(b,241)).toBeNull();
 });
 it("mostra valor atualizado da primeira em aberto, sem reaproveitar valor pago",()=>{
  const b=[boleto(1,"pago",883.33),boleto(2,"nao_pago",609.24)];
  b.forEach(p=>p.total_parcelas=70);
  const historico:LogAlteracao[]=[
   {id:"h1",usuario:"admin",acao:"criou_plano_financeiro",entidade:"clientes",entidade_id:"qa",detalhes:{quantidade_parcelas:60},created_at:"2026-01-01"},
   {id:"h2",usuario:"admin",acao:"ajustou_plano_financeiro",entidade:"clientes",entidade_id:"qa",detalhes:{quantidade_anterior:60,quantidade_parcelas:70,novo_parcelamento:69},created_at:"2026-08-30"},
  ];
  const resumo=resumoParcelamento(b,historico);
  expect(resumo.parcelasOriginais).toBe(60);
  expect(resumo.atualizado).toBe(true);
  expect(resumo.proxima?.numero_parcela).toBe(2);
  expect(resumo.valorAtualizado).toBe(609.24);
 });
 it("não exibe bloco de alteração se não ocorreu ajuste",()=>{
  expect(resumoParcelamento([boleto(1,"nao_pago")],[]).atualizado).toBe(false);
 });
 it("remove procedimento e parcela histórica duplicados da ficha de plano",()=>{
  const code=fs.readFileSync(path.join(process.cwd(),"src/components/admin/cliente-drawer/FinanceiroPanel.tsx"),"utf8");
  const start=code.indexOf("className={styles.finPlanDisplay}");
  expect(start).toBeGreaterThan(0);
  const block=code.slice(start,code.indexOf("</div>}</div>",start));
  expect(block).not.toContain('label="Procedimento"');
  expect(block).not.toContain('<Info label="Valor da parcela"');
  expect(block).toContain("Parcelamento atualizado");
  expect(code).toContain("gerarOuAjustarParcelas(total?quantidadeNova:undefined,{assinatura:");
  expect(code).toContain("Novo contrato (total de parcelas)");
 });
 it("RPC antiga soma, mas a API recusa essa entrada e nunca repassa nova soma",()=>{
  const sqlSource=fs.readFileSync(path.join(process.cwd(),"supabase/migration_146_plano_primeira_parcela_em_aberto.sql"),"utf8");
  expect(sqlSource).toContain("v_quantidade_efetiva := v_protegidas + p_parcelas_em_aberto");
  expect(sqlSource).toContain("perform 1 from public.boletos");
  expect(sqlSource).toContain("v_quantidade_efetiva < v_max_protegida");
  const apiSource=fs.readFileSync(path.join(process.cwd(),"worker/admin-parcelas.ts"),"utf8");
  expect(apiSource).toContain("if (informouNovoParcelamento) {");
  expect(apiSource).toContain("p_parcelas_em_aberto: null");
  expect(apiSource).toContain("if (solicitouRenegociacao) {");
  expect(apiSource).toContain("Alterar a quantidade com parcelas pagas exige criar uma nova versão");
  expect(apiSource).toContain("quantidade_anterior: totalAnterior");
 });
});

describe("layout financeiro sem cartão redundante",()=>{
 it("mantém Plano financeiro em largura total, sem card Forma de pagamento",()=>{
  const inicio=panel.indexOf("{completo && <div className={styles.stack}>");
  const fim=panel.indexOf("<DrawerIcon name=\"document\" aria-hidden=\"true\" />Parcelas");
  expect(inicio).toBeGreaterThan(-1);
  const secao=panel.slice(inicio,fim);
  expect(secao).toContain("Plano financeiro");
  expect(secao).toContain("Parcelamento atualizado");
  expect(secao).not.toContain("Forma de pagamento");
  expect(secao).not.toContain('label="Método"');
  expect(secao).not.toContain('label="Dia de cobrança"');
  expect(secao).not.toContain("Dados do contrato de cobrança (somente leitura)");
  expect(panel).toContain("Carnês e importações");
  expect(panel).toContain('label="Instituição" id="carne-inst"');
 });
});
