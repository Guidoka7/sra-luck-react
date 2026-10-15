type Anterior = { iniciadaEm: string; concluidaEm: string | null; erros?: number; segmentos: string[]; assinatura?: string };
type Conhecida = { status: unknown; pipelineId: unknown; stageId: unknown; updatedAt?: unknown };
type Funil = { id: string; etapas?: { id: string }[] };

/** RD rejeita NIN em id. Usa cobertura comprovada, sem reler o histórico ganho.
 * Não presume cobertura quando a passagem anterior falhou ou tinha filtros extras.
 */
export function segmentosComplementares(
  pipelines: string[], anterior: Anterior | null, catalogo: Funil[], conhecidas: Conhecida[],
): string[] {
  const id = /^[0-9a-f]{24}$/;
  if (pipelines.some((p) => !id.test(p))) throw new Error("RD_COBERTURA_FUNIL_INVALIDO");
  if (!conhecidas.length) return pipelines.map((p) => `pipeline_id:${p}`);
  if (!anterior?.concluidaEm || anterior.erros || !Number.isFinite(Date.parse(anterior.iniciadaEm))) throw new Error("RD_COBERTURA_ANTERIOR_INSUFICIENTE");
  if (anterior.assinatura?.startsWith("{")) {
    let politica: { funis?: { filtros?: { valores?: unknown[] }[] }[] };
    try { politica = JSON.parse(anterior.assinatura); } catch { throw new Error("RD_COBERTURA_ASSINATURA_INVALIDA"); }
    if (politica.funis?.some((f) => f.filtros?.some((v) => v.valores?.length))) throw new Error("RD_COBERTURA_FILTRO_ADICIONAL_ANTERIOR");
  }
  const marco = Date.parse(anterior.iniciadaEm) - 120_000;
  const alteradaDepois = (n: Conhecida) => typeof n.updatedAt === "string" && Number.isFinite(Date.parse(n.updatedAt)) && Date.parse(n.updatedAt) >= marco;
  // Webhooks podem inserir/mover registros enquanto a passagem é preparada.
  // Só admite essa exceção com alteração posterior comprovada no próprio RD.
  if (conhecidas.some((n) => n.status !== "won" && (!["lost", "ongoing"].includes(String(n.status)) || !alteradaDepois(n)))) throw new Error("RD_COBERTURA_STATUS_LOCAL_DIVERGENTE");
  const cobertura = new Map<string, string[]>();
  for (const s of anterior.segmentos) {
    const m = /^pipeline_id:([0-9a-f]{24})(?: stage_id:\(([0-9a-f,]+)\))? status:won$/.exec(s);
    if (!m) throw new Error("RD_COBERTURA_FILTRO_ANTERIOR_NAO_SUPORTADO");
    cobertura.set(m[1], m[2] ? m[2].split(",") : []);
  }
  const desde = new Date(Date.parse(anterior.iniciadaEm) - 120_000).toISOString().slice(0, 19).replace("T", " ");
  return pipelines.flatMap((p) => {
    const etapasLidas = cobertura.get(p);
    // Sem cobertura deste funil, somente pode ler se não possui registros conhecidos nele.
    if (!etapasLidas) {
      if (conhecidas.some((n) => n.pipelineId === p)) throw new Error("RD_COBERTURA_FUNIL_LOCAL_SEM_PROVA");
      return [`pipeline_id:${p}`];
    }
    const segmentos = [`pipeline_id:${p} status:(lost,ongoing)`, `pipeline_id:${p} status:won updated_at:>=\"${desde}\"`];
    if (etapasLidas.length) {
      const etapas = catalogo.find((f) => f.id === p)?.etapas;
      if (!etapas?.length || etapas.some((e) => !id.test(e.id))) throw new Error("RD_COBERTURA_CATALOGO_ETAPAS_AUSENTE");
      const faltam = etapas.map((e) => e.id).filter((e) => !etapasLidas.includes(e));
      if (conhecidas.some((n) => n.pipelineId === p && faltam.includes(String(n.stageId)) && !alteradaDepois(n))) throw new Error("RD_COBERTURA_ETAPA_LOCAL_DIVERGENTE");
      if (faltam.length) segmentos.push(`pipeline_id:${p} status:won stage_id:(${faltam.join(",")})`);
    }
    return segmentos;
  });
}
