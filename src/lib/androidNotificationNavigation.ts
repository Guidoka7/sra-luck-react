/**
 * Seleção do destino financeiro originado por notificação Android.
 * Usa SOMENTE boletos que a API autenticada devolveu para a cliente atual.
 */
export type AcaoFinanceira = "pagar" | "comprovante" | "detalhes";
export type ResultadoNavegacaoFinanceira =
  | { estado: "invalid" | "not_found"; id: null }
  | { estado: "paid" | "review" | "not_paid" | "payment" | "upload"; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function destinoFinanceiroPush(
  query: string,
  boletos: ReadonlyArray<{ id: string; status: string }>,
): ResultadoNavegacaoFinanceira | null {
  const p = new URLSearchParams(query);
  const acao = p.get("acao");
  if (acao !== "pagar" && acao !== "comprovante" && acao !== "detalhes") return null;
  const id = p.get("parcelaId") ?? "";
  if (!UUID.test(id)) return { estado: "invalid", id: null };
  const boleto = boletos.find((item) => item.id === id);
  if (!boleto) return { estado: "not_found", id: null };
  if (boleto.status === "pago") return { estado: "paid", id };
  if (boleto.status === "pendente_confirmacao") return { estado: "review", id };
  // Falha fechada: status cancelado/desconhecido nunca abre checkout ou upload.
  if (boleto.status !== "nao_pago" && boleto.status !== "rejeitado") return { estado: "not_paid", id };
  if (acao === "detalhes") return { estado: "not_paid", id };
  return { estado: acao === "comprovante" ? "upload" : "payment", id };
}
