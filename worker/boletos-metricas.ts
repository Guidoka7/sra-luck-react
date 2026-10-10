/**
 * Resultados das três RPCs de resumo de boletos.
 * Uma falha de PostgREST retorna {error} sem rejeitar a Promise; nunca
 * transformar falha técnica em "0%"/"não pode agendar".
 */
export type ResultadoMetrica<T> = { data: T | null; error: unknown | null };
export type MetricasBoletos = { porcentagem: number; podeAgendar: boolean; agendaLiberada: boolean };

export function metricasBoletosConfiaveis(
  percentual: ResultadoMetrica<number>,
  agendamento: ResultadoMetrica<boolean>,
  liberacao: ResultadoMetrica<boolean>,
): MetricasBoletos | null {
  if (percentual.error || agendamento.error || liberacao.error) return null;
  const valor = Number(percentual.data ?? 0);
  if (!Number.isFinite(valor)) return null;
  return {
    porcentagem: valor,
    podeAgendar: Boolean(agendamento.data),
    agendaLiberada: Boolean(liberacao.data),
  };
}
