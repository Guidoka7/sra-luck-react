import type { FluxoReal } from "@/lib/fluxoEtapa";
/**
 * Etapa OPERACIONAL direcionada manualmente pela equipe. Ela NÃO altera
 * confirmações de pagamento, termo assinado, reserva cirúrgica ou contrato.
 */
export const ETAPAS_OPERACIONAIS = [
  { id: "preEligibility", label: "Pagando parcelas", descricao: "Acompanhamento financeiro e parcelas" },
  { id: "financialReview", label: "Levantamento financeiro", descricao: "Análise e conferência do contrato" },
  { id: "termsConfirmed", label: "Assinatura dos termos", descricao: "Organização e confirmação da assinatura" },
  { id: "financialRelease", label: "Liberação financeira", descricao: "Conferência de assinatura, quitação e liberação" },
  { id: "surgeryConfirmed", label: "Cirurgia", descricao: "Acompanhamento da data e preparação cirúrgica" },
] as const;

export type EtapaOperacional = (typeof ETAPAS_OPERACIONAIS)[number]["id"];
export type DirecionamentoEtapa = {
  etapa: EtapaOperacional;
  /** Subfluxo real do aplicativo; versões antigas podem não ter este campo. */
  fluxo?: FluxoReal;
  marcoInicial?: string;
  /** Apenas apresentação. Jamais libera vagas ou altera status financeiro. */
  exibicaoAgenda?: "auto" | "mostrar" | "ocultar";
  motivo: string;
  usuario: string;
  em: string;
  registroId: string;
};

export const rotuloEtapaOperacional = (etapa: string | null | undefined) =>
  ETAPAS_OPERACIONAIS.find((e) => e.id === etapa)?.label ?? "Etapa não identificada";

export function etapaOperacionalValida(valor: unknown): valor is EtapaOperacional {
  return typeof valor === "string" && ETAPAS_OPERACIONAIS.some((item) => item.id === valor);
}

export function impactoMudancaEtapa(de: string, para: EtapaOperacional, dados: {
  dataTermos?: string | null;
  dataCirurgia?: string | null;
  quitacaoStatus?: string | null;
  processoConcluidoEm?: string | null;
}) {
  const antes = ETAPAS_OPERACIONAIS.findIndex((x) => x.id === de);
  const depois = ETAPAS_OPERACIONAIS.findIndex((x) => x.id === para);
  const voltar = antes >= 0 && depois < antes;
  const avisos: string[] = [];
  if (dados.dataCirurgia) avisos.push("Existe uma cirurgia agendada; a data será mantida e não será cancelada automaticamente.");
  if (dados.dataTermos) avisos.push("Existe um agendamento de termos; ele será mantido.");
  if (dados.quitacaoStatus === "paga") avisos.push("A quitação registrada continuará válida.");
  if (depois > antes && antes >= 0) avisos.push("Avançar a etapa não confirma pagamentos, assinatura nem reservas que ainda não foram registrados.");
  if (voltar) avisos.push("O histórico permanecerá íntegro. Revise os agendamentos ativos e o contrato separadamente.");
  if (dados.processoConcluidoEm) avisos.push("Processo concluído: esta ação não reabre o contrato nem estorna pagamentos.");
  return { voltar, avisos };
}
