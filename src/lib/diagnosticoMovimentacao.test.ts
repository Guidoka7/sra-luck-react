import { describe, expect, it } from "vitest";
import { diagnosticarMovimentacao } from "./diagnosticoMovimentacao";
import type { FluxoContexto } from "./fluxoEtapa";
import type { FatosFluxo } from "./revisaoGuiadaFluxo";

const registros: FluxoContexto & FatosFluxo = {
  parcelasPagas: 3, parcelasNecessarias: 3,
  solicitacaoFinanceira: true, statusRevisaoFinanceira: "aprovada",
  custeioEscolhido: true, custeioStatus: "aprovada",
  agendaTermosLiberada: true, termosAtivos: false,
  assinaturaConfirmada: false, quitacaoConfirmada: false,
  agendaCirurgicaLiberada: false, cirurgiaAgendada: false, previsaoConfirmada: false,
};
const motivo = "Regularização contratual devidamente conferida no financeiro.";

describe("diagnóstico de confirmação do fluxo", () => {
  it("permite fase de agendamento com fatos reais e justificativa", () => {
    const r = diagnosticarMovimentacao({
      restaurar: false, destino: "termsConfirmed", fluxo: "data",
      motivo, dados: registros, semMudanca: false,
    });
    expect(r.motivos).toEqual([]);
    expect(r.pendencias).toEqual([]);
    expect(r.podeContinuar).toBe(true);
  });

  it("explica pendência financeira e impede saltar para cirurgia sem confirmar fatos", () => {
    const r = diagnosticarMovimentacao({
      restaurar: false, destino: "financialRelease", fluxo: "agenda_cirurgia",
      motivo, dados: registros, semMudanca: false,
    });
    expect(r.podeContinuar).toBe(false);
    expect(r.pendencias.map(p => p.id)).toContain("quitacao");
    expect(r.motivos.join(" ")).toMatch(/quitação efetiva/i);
  });

  it("mostra incompatibilidade quando o levantamento já foi aprovado", () => {
    const r = diagnosticarMovimentacao({
      restaurar: false, destino: "financialReview", fluxo: "levantamento",
      motivo, dados: registros, semMudanca: false,
    });
    expect(r.pendencias).toEqual([]);
    expect(r.motivos.join(" ")).toContain("não corresponde à situação atual");
    expect(r.podeContinuar).toBe(false);
  });

  it("justificativa curta nunca falha em silêncio", () => {
    const r = diagnosticarMovimentacao({
      restaurar: false, destino: "termsConfirmed", fluxo: "data",
      motivo: "ajuste", dados: registros, semMudanca: false,
    });
    expect(r.motivos.join(" ")).toContain("15 caracteres");
    expect(r.podeContinuar).toBe(false);
  });

  it("restauração com justificativa válida independe dos fatos do contrato", () => {
    const r = diagnosticarMovimentacao({
      restaurar: true, destino: null, fluxo: null,
      motivo, dados: null, semMudanca: false,
    });
    expect(r.podeContinuar).toBe(true);
  });

  it("não permite aplicar a mesma configuração repetidamente", () => {
    const r = diagnosticarMovimentacao({
      restaurar: false, destino: "termsConfirmed", fluxo: "data",
      motivo, dados: registros, semMudanca: true,
    });
    expect(r.motivos.join(" ")).toContain("já estão definidos");
  });
});
