/**
 * Quando uma parcela pode receber um novo pagamento pelo app da cliente.
 *
 * Regra única usada pelo Worker (que recusa o checkout com HTTP 409) e pela
 * aba Financeiro (que não oferece formas de pagamento à parcela bloqueada).
 *
 * Estados de `boletos.status` (enum `status_boleto`, migration_003):
 * - `nao_pago` e `rejeitado` (comprovante recusado) aceitam pagamento;
 * - `pago` já foi liquidado;
 * - `pendente_confirmacao` tem comprovante ou pagamento aprovado aguardando a
 *   conferência do financeiro: pagar de novo cobraria a parcela duas vezes.
 *
 * Também bloqueiam o pagamento a parcela suspensa (`suspensa`, migration_010) e a
 * do plano encerrado por renegociação (`arquivada`, migration_147). Qualquer
 * status desconhecido falha fechado.
 */
export type MotivoBloqueioPagamento = "paga" | "em_analise" | "suspensa" | "arquivada" | "indisponivel";

export type ParcelaParaPagamento = {
  status: string | null | undefined;
  suspensa?: boolean | null;
  arquivada?: boolean | null;
};

const STATUS_PAGAVEIS: ReadonlySet<string> = new Set(["nao_pago", "rejeitado"]);

export const MENSAGEM_BLOQUEIO_PAGAMENTO: Record<MotivoBloqueioPagamento, string> = {
  paga: "Essa parcela já está paga.",
  em_analise: "O comprovante dessa parcela está em análise pelo financeiro. Aguarde a validação antes de pagar novamente.",
  suspensa: "Essa parcela está suspensa e não pode ser paga agora.",
  arquivada: "Essa parcela pertence a um plano anterior e não pode mais ser paga.",
  indisponivel: "Essa parcela não está disponível para pagamento agora.",
};

/** Motivo que impede pagar a parcela agora, ou `null` quando ela aceita pagamento. */
export function motivoBloqueioPagamento(parcela: ParcelaParaPagamento): MotivoBloqueioPagamento | null {
  if (parcela.arquivada) return "arquivada";
  if (parcela.status === "pago") return "paga";
  if (parcela.status === "pendente_confirmacao") return "em_analise";
  if (parcela.suspensa) return "suspensa";
  if (!parcela.status || !STATUS_PAGAVEIS.has(parcela.status)) return "indisponivel";
  return null;
}