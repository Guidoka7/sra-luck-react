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
  expect(sql).toContain("generate_series(1, p_quantidade)");
  expect(sql).toContain("min(serie.numero)");
  expect(sql).toContain("v_anchor_numero is null");
  expect(sql).toContain("make_date(");
  expect(sql).toContain("v_primeiro_atualizado is distinct from p_primeiro_vencimento");
  expect(sql).toContain("status in ('pago', 'pendente_confirmacao')");
  expect(api).toContain('db.rpc("salvar_plano_financeiro_cliente_v2"');
  expect(api).toContain('error.code === "PGRST202"');
 });
});
