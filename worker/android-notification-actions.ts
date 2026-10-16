/**
 * Ações nativas Android: configuração única por tipo de aviso existente.
 * O backend decide os CTAs; o APK aceita só IDs conhecidos e URLs internas.
 * Os botões não realizam pagamentos nem alteram dados sem autenticação.
 */
export type BotaoPushAndroid = {
  id: "pay" | "installments" | "payment_detail" | "upload_receipt" | "schedule" | "journey" | "benefits";
  label: string;
};

const PARCELAS: BotaoPushAndroid = { id: "installments", label: "Ver parcelas" };
const PAGAR: BotaoPushAndroid = { id: "pay", label: "Pagar agora" };
const AGENDAMENTO: BotaoPushAndroid = { id: "schedule", label: "Ver agendamento" };
const JORNADA: BotaoPushAndroid = { id: "journey", label: "Ver jornada" };
const CLUBE: BotaoPushAndroid = { id: "benefits", label: "Ver benefícios" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function definirBotoesAndroid(tipo: string | null | undefined, destino: string | null | undefined, parcelaId?: string | null): BotaoPushAndroid[] {
  const t = String(tipo ?? "").toLowerCase();
  const d = String(destino ?? "").toLowerCase();
  const temParcela = UUID.test(parcelaId ?? "");

  if (t === "parcela_atrasada" || t === "parcela_vencer") {
    return temParcela ? [PAGAR, PARCELAS] : [PARCELAS];
  }
  if (t === "comprovante_rejeitado") {
    return temParcela ? [{ id: "upload_receipt", label: "Enviar comprovante" }, PARCELAS] : [PARCELAS];
  }
  if (t === "comprovante_recebido") return [{ id: "installments", label: "Acompanhar análise" }];
  if (t === "pagamento_confirmado") return [{ id: "payment_detail", label: "Ver pagamento" }];
  if (t === "plano_quitado") return [{ id: "installments", label: "Ver histórico" }];
  if (t.startsWith("clube_") || d === "clube" || d === "premios") return [CLUBE];
  if (t === "previsao_liberacao" || t === "processo_concluido" || d === "jornada") return [JORNADA];
  if (t.startsWith("termos_") || t.startsWith("cirurgia_") || t === "agenda_cirurgica_liberada" ||
      t === "revisao_aprovada" || t === "previsao_cirurgia" || t === "quitacao_confirmada" ||
      d === "agenda") return [AGENDAMENTO];
  if (d === "pagamentos" || d === "parcelas" || d === "financeiro") return [PARCELAS];
  return [];
}
