/**
 * Resposta padronizada para rotas antigas desativadas (auditoria de 06/11/2026,
 * achados SL-07 e SL-09). 410 Gone: a rota existiu, não tem mais consumidor no
 * frontend e foi substituída por um fluxo auditado, indicado em rotasAuditadas.
 */
export const CODIGO_ROTA_LEGADA = "ROTA_LEGADA_DESATIVADA";

export function rotaLegadaDesativada(erro: string, rotasAuditadas: string[]): Response {
  return new Response(JSON.stringify({ erro, codigo: CODIGO_ROTA_LEGADA, rotasAuditadas }), {
    status: 410,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
