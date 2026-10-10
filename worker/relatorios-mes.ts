/**
 * Validação do filtro de competência nos relatórios administrativos.
 * Usa o mês civil operacional (São Paulo/Brasília), inclusive perto de 00h UTC.
 */
import { dataCivilValida, hojeSaoPaulo } from "../src/lib/dataCivil";

export function mesRelatorioValido(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  return dataCivilValida(value + "-01");
}

export function mesRelatorio(periodo: unknown, hoje = hojeSaoPaulo()): string {
  if (!dataCivilValida(hoje)) throw new Error("DATA_CIVIL_INVALIDA");
  return mesRelatorioValido(periodo) ? periodo : hoje.slice(0, 7);
}
