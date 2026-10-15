/** Data de fechamento preenchida no RD, sem fallback para criação/previsão. */
export function temDataFechamento(raw: Record<string, unknown>): boolean {
  return typeof raw.closed_at === "string" && raw.closed_at.trim().length > 0;
}

/** Mantém somente a seleção de funis; etapas/status não limitam este modo. */
export function filtroPorFechamento(
  raw: Record<string, unknown>, pipelineId: string | null,
  todosFunis: boolean, funis: { pipelineId: string }[],
): string | null {
  if (!todosFunis && !funis.some((f) => f.pipelineId === pipelineId)) return "Fora dos funis configurados.";
  return temDataFechamento(raw) ? null : "Data de fechamento não preenchida no RD.";
}

/** Verifica presença localmente, sem supor operador RDQL de existência. */
export function segmentosPorFechamento(todosFunis: boolean, funis: { pipelineId: string }[]): string[] {
  return todosFunis ? [""] : funis.map((f) => `pipeline_id:${f.pipelineId}`);
}
