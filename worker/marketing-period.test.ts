import { describe, expect, it } from "vitest";
import { marketingPeriodLabel, marketingPeriodRange, parseMarketingMonth } from "../src/lib/marketingPeriod";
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
 it("rotula o histórico completo sem restringir ao ano atual",()=>{
  expect(marketingPeriodLabel(null)).toBe("Todos os anos");
  expect(marketingPeriodLabel(2026)).toBe("2026");
 });
 it("busca todos os anos, inclusive anteriores a 2020, sem incluir registros sem data",async()=>{
  const rows=[{id:"antigo",data_fechamento_contrato:"2018-06-01"},{id:"atual",data_fechamento_contrato:"2026-10-20"},{id:"sem-data",data_fechamento_contrato:null}];
  let notCalled=false;
  const query={
   select:()=>query,
   gte:()=>{throw new Error("Não deve limitar início para Todos os anos");},
   lt:()=>{throw new Error("Não deve limitar fim para Todos os anos");},
   not:(column:string,op:string,value:null)=>{expect([column,op,value]).toEqual(["data_fechamento_contrato","is",null]);notCalled=true;return query;},
   order:()=>query,
   range:async()=>({data:rows.filter(row=>row.data_fechamento_contrato!==null),error:null})
  };
  const db={from:()=>query} as unknown as Parameters<typeof paginarMarketing>[0];
  const result=await paginarMarketing<{id:string}>(db,"clientes","id,data_fechamento_contrato",null,"data_fechamento_contrato");
  expect(notCalled).toBe(true);
  expect(result.map(row=>row.id)).toEqual(["antigo","atual"]);
 });
 it("impede mês específico junto de Todos os anos",async()=>{
  const db={} as Parameters<typeof paginarMarketing>[0];
  await expect(paginarMarketing(db,"clientes","id",null,"data_fechamento_contrato",undefined,10)).rejects.toThrow("PERIODO_MARKETING_INVALIDO");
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
