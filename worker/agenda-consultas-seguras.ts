/**
 * Retorna null se a contagem de ocupação não foi confirmada pelo banco.
 * null não pode ser interpretado como 0 vagas ocupadas no agendamento.
 */
export function ocupacaoAgendaConfirmada(resultado: { count: number | null; error?: unknown }): number | null {
  if (resultado.error || !Number.isSafeInteger(resultado.count) || resultado.count === null || resultado.count < 0) return null;
  return resultado.count;
}
