/**
 * Recebimento computável em métricas de caixa: somente baixa validada.
 * Comprovantes pendentes/rejeitados seguem visíveis nas telas de
 * conferência, mas não aumentam indicadores de receita recebida.
 */
export function recebimentosValidados<T extends { status_validacao?: unknown }>(itens: T[]): T[] {
  return itens.filter((item) => item.status_validacao === "validado");
}
