/**
 * Filtros civis do Financeiro da Sra. Luck.
 * O mês atual é definido pelo calendário operacional America/Sao_Paulo,
 * nunca pelo mês UTC da função serverless.
 */
import { dataCivilValida, hojeSaoPaulo } from "../src/lib/dataCivil";

export function dataFinanceiraValida(value: unknown): value is string {
  return typeof value === "string" && dataCivilValida(value);
}

export function periodoFinanceiro(url: URL, hoje = hojeSaoPaulo()) {
  if (!dataCivilValida(hoje)) throw new Error("DATA_CIVIL_INVALIDA");
  const inicioPadrao = hoje.slice(0, 7) + "-01";
  const inicio = dataFinanceiraValida(url.searchParams.get("inicio")) ? url.searchParams.get("inicio")! : inicioPadrao;
  const fim = dataFinanceiraValida(url.searchParams.get("fim")) ? url.searchParams.get("fim")! : hoje;
  return inicio <= fim ? { inicio, fim } : { inicio: fim, fim: inicio };
}
