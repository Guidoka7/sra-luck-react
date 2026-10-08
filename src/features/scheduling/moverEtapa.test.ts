import { describe, expect, it } from "vitest";
import { destinoAnterior, destinoPosterior, movimentoEtapa } from "./moverEtapa";
import type { CartaoCliente } from "./types";

function cartao(extra: Partial<CartaoCliente> = {}): CartaoCliente {
  return {
    id: "c1", nome: "Cliente", cpf: null, procedimento: null, cartaDeCredito: 20000, totalParcelas: 12, parcelasPagas: 6,
    parcelasFaltantes: 2, agendamentoId: "ag", dataTermos: null, horarioTermos: null, termosResponsavel: null,
    comparecimentoStatus: "pendente", quitacaoStatus: "pendente", previsaoCirurgia: null, previsaoConfirmadaEm: null,
    agendaCirurgicaLiberadaEm: null, dataCirurgia: null, pagamentoCirurgiaConfirmadoEm: null, prazoCirurgico: null,
    liberacaoFinanceiraSolicitadaEm: null, parcelasNecessarias: 8, percentualRegra: 60, statusCirurgia: null,
    custeioStatus: null, custeioForma: null, custeioSaldo: null, statusRevisaoFinanceira: null, financeiroConfirmadoEm: null,
    custeioConfirmadoEm: null, proximaParcelaEm: null, termosAssinadosEm: null, comparecimentoEm: null, quitacaoEm: null,
    prazoAjusteDias: 0, agendaCirurgicaLiberadaManualmente: false, horarioCirurgia: null, cirurgiaEscolhidaEm: null,
    processoConcluidoEm: null, ...extra,
  };
}

describe("mover etapa (migration_141)", () => {
  it("volta da etapa 2 para a 1 apagando a solicitação e sem mexer nas parcelas", () => {
    const m = movimentoEtapa(cartao({ agendamentoId: null }), "financialReview", "preEligibility", false);
    expect(m?.tipo).toBe("voltar");
    if (m?.tipo !== "voltar") return;
    expect(m.efeitos.join(" ")).toMatch(/solicitação de liberação financeira é apagada/);
    expect(m.efeitos.join(" ")).toMatch(/Parcelas, comprovantes e pagamentos não são alterados/);
    expect(m.efeitos.join(" ")).not.toMatch(/termos/);
  });

  it("voltar de termos/cirurgia para o levantamento cancela termos e desmarca a cirurgia", () => {
    const m = movimentoEtapa(cartao({ dataTermos: "2026-09-20", dataCirurgia: "2026-12-10" }), "surgeryConfirmed", "financialReview", false);
    expect(m?.tipo).toBe("voltar");
    if (m?.tipo !== "voltar") return;
    expect(m.efeitos[0]).toMatch(/cirurgia de 10\/12\/2026 é desmarcada/);
    expect(m.efeitos.join(" ")).toMatch(/termos de 20\/09\/2026 é cancelado/);
    expect(m.efeitos.join(" ")).toMatch(/levantamento financeiro é reaberto/);
  });

  it("voltar da cirurgia para a liberação só desmarca a cirurgia", () => {
    const m = movimentoEtapa(cartao({ dataCirurgia: "2026-12-10" }), "surgeryConfirmed", "financialRelease", false);
    expect(m).toEqual({ tipo: "voltar", efeitos: [expect.stringMatching(/desmarcada/), expect.stringMatching(/continua liberada/)] });
  });

  it("a etapa 3 depende da data dos termos e oferece Reagendar", () => {
    const m = movimentoEtapa(cartao({ dataTermos: "2026-09-20" }), "financialRelease", "termsConfirmed", false);
    expect(m).toMatchObject({ tipo: "bloqueado", acao: { id: "reagendar" } });
  });

  it("só o avanço 1 → 2 é direto; os outros apontam para a ação real", () => {
    expect(movimentoEtapa(cartao({ agendamentoId: null }), "preEligibility", "financialReview", false)?.tipo).toBe("avancar");
    expect(movimentoEtapa(cartao(), "preEligibility", "termsConfirmed", false)).toMatchObject({ tipo: "bloqueado", acao: null });
    expect(movimentoEtapa(cartao({ agendamentoId: null }), "financialReview", "termsConfirmed", false)).toMatchObject({ tipo: "bloqueado", acao: { id: "agendaTermos" } });
    expect(movimentoEtapa(cartao(), "termsConfirmed", "financialRelease", false)).toMatchObject({ tipo: "bloqueado", acao: { id: "reagendar" } });
    expect(movimentoEtapa(cartao({ agendaCirurgicaLiberadaEm: "2026-09-25T10:00:00Z" }), "financialRelease", "surgeryConfirmed", false)).toMatchObject({ tipo: "bloqueado", acao: { id: "agendarCirurgia" } });
    expect(movimentoEtapa(cartao(), "financialRelease", "surgeryConfirmed", false)).toMatchObject({ tipo: "bloqueado", acao: { id: "liberacao" } });
  });

  it("processo concluído não muda de etapa", () => {
    expect(movimentoEtapa(cartao(), "surgeryConfirmed", "financialReview", true)).toMatchObject({ tipo: "bloqueado", acao: null });
  });

  it("botões rápidos: anterior pula a etapa 3 a partir da 4", () => {
    expect(destinoAnterior("preEligibility")).toBeNull();
    expect(destinoAnterior("termsConfirmed")).toBe("financialReview");
    expect(destinoAnterior("financialRelease")).toBe("financialReview");
    expect(destinoAnterior("surgeryConfirmed")).toBe("financialRelease");
    expect(destinoPosterior("preEligibility")).toBe("financialReview");
    expect(destinoPosterior("surgeryConfirmed")).toBeNull();
  });
});
