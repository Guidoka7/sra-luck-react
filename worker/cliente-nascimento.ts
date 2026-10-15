import { dataCivilValida } from "../src/lib/dataCivil";

/**
 * Normaliza o campo de nascimento usado no login, sem alterar os formatos
 * já suportados: ISO (AAAA-MM-DD) ou brasileiro (DD/MM/AAAA, DD-MM-AAAA).
 *
 * Rejeitar uma data impossível ANTES da consulta ao cadastro evita que
 * ela seja tratada como credencial normal e enviada à camada de eventos.
 */
export function normalizarDataNascimento(valor: string): string {
  const bruto = valor.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(bruto)
    ? bruto
    : (() => {
      const match = /^(\d{2})[\/-](\d{2})[\/-](\d{4})$/.exec(bruto);
      return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
    })();
  return iso && dataCivilValida(iso) ? iso : "";
}
