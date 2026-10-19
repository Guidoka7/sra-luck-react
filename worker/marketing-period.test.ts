import { describe, expect, it } from "vitest";
import { marketingPeriodRange, parseMarketingMonth } from "../src/lib/marketingPeriod";
import { paginarMarketing } from "./admin-marketing-ecosystem";

describe("filtro anual e mensal do Marketing",()=>{
 it("preserva a consulta do ano inteiro quando o mês não é informado",()=>{
  expect(marketingPeriodRange(2026)).toEqual({inicio:"2026-01-01T03:00:00Z",fim:"2027-01-01T03:00:00Z"});
 });
 it("delimita fevereiro bissexto e a virada de dezembro sem incluir o próximo mês",()=>{
  expect(marketingPeriodRange(2024,2)).toEqual({inicio:"2024-02-01T03:00:00Z",fim:"2024-03-01T03:00:00Z"});
  expect(marketingPeriodRange(2026,12)).toEqual({inicio:"2026-12-01T03:00:00Z",fim:"2027-01-01T03:00:00Z"});
 });
 it.each(["0","13","1.5","","NaN","1e1"])("rejeita mês inválido %s",v=>expect(parseMarketingMonth(v)).toBeNull());
 it("aceita apenas meses inteiros de 1 a 12",()=>{
  expect(parseMarketingMonth("1")).toBe(1);expect(parseMarketingMonth("12")).toBe(12);
  expect(()=>marketingPeriodRange(2026,13)).toThrow();
 });
 it.each(["created_at","data_venda"] as const)("aplica o intervalo de São Paulo à coluna %s",async col=>{
  const rows=[{id:"antes",[col]:"2026-02-01T02:59:59Z"},{id:"inicio",[col]:"2026-02-01T03:00:00Z"},{id:"fim",[col]:"2026-03-01T02:59:59Z"},{id:"depois",[col]:"2026-03-01T03:00:00Z"}];
  let lower="",upper="",column="";
  const query={select:()=>query,gte:(k:string,v:string)=>{column=k;lower=v;return query},lt:(_k:string,v:string)=>{upper=v;return query},order:()=>query,range:async()=>({data:rows.filter(r=>r[column as typeof col]!>=lower&&r[column as typeof col]!<upper),error:null})};
  const db={from:()=>query} as unknown as Parameters<typeof paginarMarketing>[0];
  const result=await paginarMarketing<{id:string}>(db,col==="created_at"?"clientes":"novas_vendas","id,"+col,2026,col,undefined,2);
  expect(result.map(r=>r.id)).toEqual(["inicio","fim"]);
 });
});
