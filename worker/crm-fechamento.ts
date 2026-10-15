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

export type NegociacaoImportada = { id: string; criadoEm: unknown };
const ID_RD = /^[0-9a-f]{24}$/;
const MAX_IDS_POR_CONSULTA = 100;

/** Exclui IDs no próprio RD. Janelas disjuntas limitam o tamanho de cada URL.
 * Não divide os IDs em consultas independentes: isso voltaria a trazer os outros lotes.
 * IDs sem data ficam excluídos de TODAS as janelas. Não consulta novamente para descobri-la.
 */
export function segmentosSemImportadas(bases: string[], importadas: NegociacaoImportada[]): string[] {
  if (!bases.length) return [];
  const unicas = new Map(importadas.map((n) => [n.id, n]));
  const semData: string[] = [];
  const porData = new Map<string, string[]>();
  for (const n of unicas.values()) {
    if (!ID_RD.test(n.id)) throw new Error("RD_IMPORTACAO_ID_LOCAL_INVALIDO");
    const instante = typeof n.criadoEm === "string" ? Date.parse(n.criadoEm) : NaN;
    if (!Number.isFinite(instante)) { semData.push(n.id); continue; }
    // Precisão do cursor RD é um segundo; registros do mesmo segundo ficam juntos.
    const data = new Date(instante).toISOString().slice(0, 19).replace("T", " ");
    const ids = porData.get(data) ?? [];
    ids.push(n.id);
    porData.set(data, ids);
  }
  if (semData.length > MAX_IDS_POR_CONSULTA) throw new Error("RD_IMPORTACAO_EXCLUSAO_SEM_DATA_LIMITE");
  const grupos = [...porData].sort(([a], [b]) => a.localeCompare(b));
  const janelas: { desde: string | null; ate: string | null; ids: string[] }[] = [];
  let desde: string | null = null;
  let ids: string[] = [];
  for (const [data, doSegundo] of grupos) {
    if (doSegundo.length + semData.length > MAX_IDS_POR_CONSULTA) throw new Error("RD_IMPORTACAO_EXCLUSAO_MESMO_SEGUNDO_LIMITE");
    if (ids.length + doSegundo.length + semData.length > MAX_IDS_POR_CONSULTA) {
      janelas.push({ desde, ate: data, ids });
      desde = data;
      ids = [];
    }
    ids.push(...doSegundo);
  }
  janelas.push({ desde, ate: null, ids });
  return bases.flatMap((base) => janelas.map((j) => {
    const excluir = [...semData, ...j.ids];
    return [base, j.desde ? `created_at:>=\"${j.desde}\"` : "", j.ate ? `created_at:<\"${j.ate}\"` : "",
      excluir.length ? `-id:(${excluir.join(",")})` : ""].filter(Boolean).join(" ");
  }));
}
