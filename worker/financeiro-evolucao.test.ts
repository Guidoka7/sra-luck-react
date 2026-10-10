import { describe, expect, it } from "vitest";
import { registrarEvolucaoFinanceira, type EvolucaoFinanceira } from "./financeiro-evolucao";

const movimento = (overrides: Record<string, unknown> = {}) => ({
  vencimento: "2026-09-20",
  dataRecebida: "2026-10-02",
  emPeriodo: true,
  recebidoNoPeriodo: true,
  valorPrevisto: 500,
  valorRealizado: 520,
  vencido: false,
  receitaFutura: 0,
  receitaRealizada: 130,
  ...overrides,
});

describe("competência do gráfico financeiro", () => {
  it("quando vencimento e pagamento ocorrem em meses distintos, separa previsto e recebido", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento());
    expect([...mapa.keys()]).toEqual(["2026-09", "2026-10"]);
    expect(mapa.get("2026-09")).toMatchObject({ previsto: 500, realizado: 0 });
    expect(mapa.get("2026-10")).toMatchObject({ previsto: 0, realizado: 520, receitaRealizada: 130 });
  });

  it("quando ambos ocorrem no mesmo mês, agrupa em uma única competência", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento({ dataRecebida: "2026-09-25" }));
    expect(mapa.size).toBe(1);
    expect(mapa.get("2026-09")).toMatchObject({ previsto: 500, realizado: 520 });
  });

  it("período só do vencimento não leva valores previstos ao mês do recebimento", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento({ recebidoNoPeriodo: false }));
    expect([...mapa.keys()]).toEqual(["2026-09"]);
    expect(mapa.get("2026-09")).toMatchObject({ previsto: 500, realizado: 0 });
  });

  it("período só do recebimento não contabiliza previsão de outro mês", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento({ emPeriodo: false }));
    expect([...mapa.keys()]).toEqual(["2026-10"]);
    expect(mapa.get("2026-10")).toMatchObject({ previsto: 0, realizado: 520 });
  });

  it("preserva vencido e receita futura na competência do vencimento", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento({ vencido: true, receitaFutura: 75 }));
    expect(mapa.get("2026-09")).toMatchObject({ vencido: 500, receitaFutura: 75 });
    expect(mapa.get("2026-10")).toMatchObject({ vencido: 0, receitaFutura: 0 });
  });

  it("sem datas nem valores no período, não cria ponto artificial", () => {
    const mapa = new Map<string, EvolucaoFinanceira>();
    registrarEvolucaoFinanceira(mapa, movimento({ vencimento: null, dataRecebida: null, emPeriodo: false, recebidoNoPeriodo: false }));
    expect(mapa.size).toBe(0);
  });
});
