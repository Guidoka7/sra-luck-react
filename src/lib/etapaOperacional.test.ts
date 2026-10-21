import { describe, expect, it } from "vitest";
import { ETAPAS_OPERACIONAIS, etapaOperacionalValida, impactoMudancaEtapa, rotuloEtapaOperacional } from "./etapaOperacional";

describe("direcionamento operacional da jornada", () => {
  it("oferece exatamente as cinco etapas operacionais", () => {
    expect(ETAPAS_OPERACIONAIS.map((e) => e.id)).toEqual([
      "preEligibility", "financialReview", "termsConfirmed", "financialRelease", "surgeryConfirmed",
    ]);
    expect(etapaOperacionalValida("preEligibility")).toBe(true);
    expect(etapaOperacionalValida("surgeryConfirmed")).toBe(true);
    expect(etapaOperacionalValida("concluido")).toBe(false);
    expect(etapaOperacionalValida("__proto__")).toBe(false);
    expect(rotuloEtapaOperacional("preEligibility")).toBe("Pagando parcelas");
  });

  it("ao retornar de cirurgia para parcelas alerta sobre a cirurgia e mantém os fatos", () => {
    const impacto = impactoMudancaEtapa("surgeryConfirmed", "preEligibility", {
      dataCirurgia: "2026-12-10", dataTermos: "2026-10-21", quitacaoStatus: "paga",
    });
    expect(impacto.voltar).toBe(true);
    expect(impacto.avisos.join(" ")).toContain("cirurgia agendada");
    expect(impacto.avisos.join(" ")).toContain("quitação");
    expect(impacto.avisos.join(" ")).toContain("não será cancelada automaticamente");
  });

  it("ao avançar não promete confirmar documentos ou pagamentos", () => {
    const impacto = impactoMudancaEtapa("preEligibility", "surgeryConfirmed", {});
    expect(impacto.voltar).toBe(false);
    expect(impacto.avisos.join(" ")).toContain("não confirma pagamentos");
  });
});
