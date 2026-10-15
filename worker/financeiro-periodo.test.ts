import { describe, expect, it } from "vitest";
import { dataFinanceiraValida, periodoFinanceiro } from "./financeiro-periodo";

const url = (qs = "") => new URL("https://exemplo.invalid/api/admin/financeiro" + qs);

describe("filtros civis do Financeiro", () => {
  it("usa o primeiro dia do mês operacional, não o mês UTC", () => {
    expect(periodoFinanceiro(url(), "2026-09-30")).toEqual({ inicio: "2026-09-01", fim: "2026-09-30" });
    expect(periodoFinanceiro(url(), "2026-10-01")).toEqual({ inicio: "2026-10-01", fim: "2026-10-01" });
  });

  it("mantém datas válidas fornecidas no filtro", () => {
    expect(periodoFinanceiro(url("?inicio=2026-09-01&fim=2026-09-30"), "2026-10-10")).toEqual({ inicio: "2026-09-01", fim: "2026-09-30" });
  });

  it("mantém a inversão existente para intervalo fora de ordem", () => {
    expect(periodoFinanceiro(url("?inicio=2026-09-30&fim=2026-09-01"), "2026-10-10")).toEqual({ inicio: "2026-09-01", fim: "2026-09-30" });
  });

  it("não aceita dia 30 de fevereiro, mês 13 ou dia zero", () => {
    for (const invalido of ["2026-02-30", "2026-13-01", "2026-01-00", "2025-02-29", "2026-10-10T23:59:59Z"]) {
      expect(dataFinanceiraValida(invalido)).toBe(false);
    }
    expect(dataFinanceiraValida("2024-02-29")).toBe(true);
  });

  it("reverte filtros inválidos às datas operacionais existentes", () => {
    expect(periodoFinanceiro(url("?inicio=2026-02-30&fim=2026-13-01"), "2026-10-10")).toEqual({ inicio: "2026-10-01", fim: "2026-10-10" });
  });

  it("protege os cálculos quando a data operacional injetada é inválida", () => {
    expect(() => periodoFinanceiro(url(), "2026-02-30")).toThrow("DATA_CIVIL_INVALIDA");
  });
});
