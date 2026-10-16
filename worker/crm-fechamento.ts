/** Bloqueio explícito das negociações pertencentes aos funis excluídos pelo usuário. */
export const FUNIS_RD_PROIBIDOS = new Set([
  "6a8b75848c852b0025915449", // Inadimplentes
  "6a7dbf8ba0fbb100297edb76", // Vendas
]);
export function funilRdProibido(pipelineId: string | null | undefined): boolean {
  return typeof pipelineId === "string" && FUNIS_RD_PROIBIDOS.has(pipelineId);
}

/** Data de fechamento preenchida no RD, sem fallback para criação/previsão. */
export function temDataFechamento(raw: Record<string, unknown>): boolean {
  return typeof raw.closed_at === "string" && raw.closed_at.trim().length > 0;
}

/** Campo exato do CRM; não inferir modalidade pelo nome, campanha ou contato. */
export function temTipoAgendamento(raw: Record<string, unknown>): boolean {
  const slug = "tipo-de-agendamento-presencial-ou-online";
  const campos = raw.custom_fields;
  let valor: unknown;
  if (Array.isArray(campos)) {
    const campo = campos.find((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const c = item as Record<string, unknown>;
      const meta = c.custom_field as Record<string, unknown> | undefined;
      return (c.slug ?? meta?.slug) === slug;
    }) as Record<string, unknown> | undefined;
    valor = campo?.value;
  } else if (campos && typeof campos === "object") {
    valor = (campos as Record<string, unknown>)[slug];
  }
  // O campo é de escolha única. Listas ambíguas não comprovam uma modalidade.
  if (Array.isArray(valor)) valor = valor.length === 1 ? valor[0] : undefined;
  return typeof valor === "string" && ["presencial", "online"].includes(valor.trim().toLowerCase());
}

/** Exige os dois campos, mantendo funis e qualquer status/etapa. */
export function filtroPorFechamento(
  raw: Record<string, unknown>, pipelineId: string | null,
  todosFunis: boolean, funis: { pipelineId: string }[],
): string | null {
  if (funilRdProibido(pipelineId)) return "Funil excluído da sincronização por regra administrativa.";
  if (!todosFunis && !funis.some((f) => f.pipelineId === pipelineId)) return "Fora dos funis configurados.";
  if (!temDataFechamento(raw)) return "Data de fechamento não preenchida no RD.";
  return temTipoAgendamento(raw) ? null : "Tipo de agendamento deve ser Presencial ou Online no RD.";
}

/** Verifica presença localmente, sem supor operador RDQL de existência. */
export function segmentosPorFechamento(todosFunis: boolean, funis: { pipelineId: string }[]): string[] {
  // Seleção genérica é proibida nesta política: nunca percorrer Inadimplentes/Vendas.
  return todosFunis ? [] : funis.filter((f) => !funilRdProibido(f.pipelineId)).map((f) => `pipeline_id:${f.pipelineId}`);
}

/** Consulta direcionada no RD: os dois campos são filtrados na origem.
 * Ano 0001 é o início do intervalo ISO válido, sem recorte comercial por data.
 * Os segmentos/cursor permanecem intactos; a defesa local continua obrigatória.
 */
export function consultaPorFechamento(segmento: string): string {
  const requisitos = 'closed_at:>="0001-01-01 00:00:00" (@tipo-de-agendamento-presencial-ou-online:Presencial or @tipo-de-agendamento-presencial-ou-online:Online)';
  return segmento ? `(${segmento}) ${requisitos}` : requisitos;
}
