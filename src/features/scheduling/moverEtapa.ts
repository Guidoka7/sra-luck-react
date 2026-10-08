import { dataBr } from "./api";
import type { CartaoCliente, EstagioCentral } from "./types";

/**
 * O que acontece ao mover a cliente da etapa real para `destino` — mesmas
 * regras de `agenda_mover_etapa` (migration_141), aqui só para explicar antes
 * de confirmar. O banco revalida tudo.
 */
export const ORDEM_ETAPAS: EstagioCentral[] = ["preEligibility", "financialReview", "termsConfirmed", "financialRelease", "surgeryConfirmed"];

/** Atalho para a ação real que leva à etapa quando ela não pode ser forçada. */
export type AcaoMovimento = "reagendar" | "agendarCirurgia" | "liberacao" | "agendaTermos";

export type Movimento =
  | { tipo: "voltar" | "avancar"; efeitos: string[] }
  | { tipo: "bloqueado"; motivo: string; acao: { id: AcaoMovimento; rotulo: string } | null };

const idx = (s: EstagioCentral) => ORDEM_ETAPAS.indexOf(s);

export function movimentoEtapa(c: CartaoCliente, real: EstagioCentral, destino: EstagioCentral, concluido: boolean): Movimento | null {
  if (destino === real && !concluido) return null;
  if (concluido) return { tipo: "bloqueado", motivo: "O processo desta cliente já foi concluído e não muda mais de etapa.", acao: null };
  const r = idx(real), d = idx(destino);

  if (d > r) {
    if (real === "preEligibility" && destino === "financialReview") return { tipo: "avancar", efeitos: [
      "A solicitação de liberação financeira é registrada em nome da cliente, mesmo sem o mínimo de parcelas.",
      "A cliente entra na fila de Levantamento financeiro.",
    ] };
    if (d > r + 1) return { tipo: "bloqueado", motivo: "Avance uma etapa por vez: conclua primeiro a etapa atual.", acao: null };
    if (destino === "termsConfirmed") return { tipo: "bloqueado", acao: { id: "agendaTermos", rotulo: "Ver Agenda de Termos" },
      motivo: "Esta etapa começa quando a cliente escolhe a data dos termos no app, depois do levantamento concluído e da forma de pagamento escolhida." };
    if (destino === "financialRelease") return { tipo: "bloqueado", acao: c.agendamentoId ? { id: "reagendar", rotulo: "Reagendar termos" } : null,
      motivo: `Esta etapa começa automaticamente no dia dos termos (${dataBr(c.dataTermos)}). Para antecipar, reagende os termos para uma data anterior.` };
    return c.agendaCirurgicaLiberadaEm
      ? { tipo: "bloqueado", acao: { id: "agendarCirurgia", rotulo: "Agendar cirurgia" }, motivo: "Esta etapa começa quando a data da cirurgia é escolhida." }
      : { tipo: "bloqueado", acao: c.agendamentoId ? { id: "liberacao", rotulo: "Gerenciar liberação" } : null,
          motivo: "A agenda cirúrgica ainda não foi liberada. Libere a agenda e depois escolha a data da cirurgia." };
  }

  if (destino === "termsConfirmed") return { tipo: "bloqueado", acao: real === "financialRelease" && c.agendamentoId ? { id: "reagendar", rotulo: "Reagendar termos" } : null,
    motivo: "Esta etapa depende da data dos termos: reagende para uma data futura ou volte a cliente para Levantamento financeiro." };

  const efeitos: string[] = [];
  if (r === idx("surgeryConfirmed")) efeitos.push(`A cirurgia de ${dataBr(c.dataCirurgia)} é desmarcada e a vaga volta para a Agenda Cirúrgica.`);
  if (destino === "financialRelease") {
    efeitos.push("A agenda cirúrgica continua liberada para escolher uma nova data.");
    return { tipo: "voltar", efeitos };
  }
  if (r >= idx("termsConfirmed")) efeitos.push(`O agendamento dos termos de ${dataBr(c.dataTermos)} é cancelado, a vaga volta para a agenda e a cliente recebe o aviso de cancelamento.`);
  efeitos.push("O levantamento financeiro é reaberto: saldo e formas de pagamento precisam ser confirmados de novo e a cliente escolhe a forma de pagamento outra vez.");
  if (destino === "preEligibility") efeitos.push("A solicitação de liberação financeira é apagada: a cliente volta a pagar parcelas e precisa solicitar de novo no app.");
  efeitos.push("Parcelas, comprovantes e pagamentos não são alterados.");
  return { tipo: "voltar", efeitos };
}

/** Destino dos botões rápidos: etapa anterior/posterior à real (a 3 depende da data, então volta pula para a 2). */
export function destinoAnterior(real: EstagioCentral): EstagioCentral | null {
  if (real === "preEligibility") return null;
  if (real === "financialRelease") return "financialReview";
  return ORDEM_ETAPAS[idx(real) - 1];
}

export function destinoPosterior(real: EstagioCentral): EstagioCentral | null {
  return ORDEM_ETAPAS[idx(real) + 1] ?? null;
}
