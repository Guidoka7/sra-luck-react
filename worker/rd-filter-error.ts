/** Diagnóstico técnico de filtro, sem token, payload comercial nem IDs de clientes. */
export function diagnosticoFiltroRd(data: Record<string, unknown>): { codigo: string; campo: string; mensagem: string }[] {
  const obj = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const texto = (v: unknown) => typeof v === "string" ? v
    .replace(/Bearer\s+\S+/gi, "[credencial]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[valor]")
    .replace(/\b[0-9a-f]{24}\b/gi, "[id]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi, "[email]")
    .slice(0, 500) : "";
  const erros = Array.isArray(data.errors) ? data.errors : [data.error ?? data];
  return erros.slice(0, 5).map((e) => {
    const o = obj(e);
    return { codigo: texto(o.code ?? o.error_type ?? o.type), campo: texto(o.field ?? o.path ?? o.parameter),
      mensagem: texto(o.message ?? o.error_message ?? o.detail ?? (typeof e === "string" ? e : "")) };
  });
}
