import { describe, expect, it } from "vitest";
import { metricasBoletosConfiaveis } from "./boletos-metricas";

describe("indicadores da cliente: falhas de RPC não são exibidas como números reais", () => {
  it("mantém exatamente os valores quando as três RPCs funcionam", () => {
    expect(metricasBoletosConfiaveis(
      { data: 70.25, error: null },
      { data: true, error: null },
      { data: false, error: null },
    )).toEqual({ porcentagem: 70.25, podeAgendar: true, agendaLiberada: false });
  });

  it("uma falha do cálculo percentual não vira 0% de pagamento", () => {
    expect(metricasBoletosConfiaveis(
      { data: null, error: { code: "DB_UNAVAILABLE" } },
      { data: true, error: null },
      { data: true, error: null },
    )).toBeNull();
  });

  it("uma falha do agendamento não vira 'não pode agendar'", () => {
    expect(metricasBoletosConfiaveis(
      { data: 80, error: null },
      { data: null, error: { code: "TIMEOUT" } },
      { data: true, error: null },
    )).toBeNull();
  });

  it("uma falha da liberação não vira agenda bloqueada", () => {
    expect(metricasBoletosConfiaveis(
      { data: 80, error: null },
      { data: true, error: null },
      { data: null, error: { code: "TIMEOUT" } },
    )).toBeNull();
  });

  it("a compatibilidade com resultados nulos válidos permanece", () => {
    expect(metricasBoletosConfiaveis(
      { data: null, error: null },
      { data: null, error: null },
      { data: null, error: null },
    )).toEqual({ porcentagem: 0, podeAgendar: false, agendaLiberada: false });
  });

  it("números não finitos não contaminam o indicador", () => {
    expect(metricasBoletosConfiaveis(
      { data: Number.NaN, error: null },
      { data: false, error: null },
      { data: false, error: null },
    )).toBeNull();
  });
});
