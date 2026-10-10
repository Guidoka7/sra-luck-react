import { describe, expect, it } from "vitest";
import { mesRelatorio, mesRelatorioValido } from "./relatorios-mes";

describe("competência mensal dos relatórios", () => {
  it("não aceita mês 00, 13 ou intervalo de mês não padronizado", () => {
    for (const val of ["2026-00", "2026-13", "2026-1", "2026-10-31", "2026/10", "", null]) {
      expect(mesRelatorioValido(val)).toBe(false);
    }
  });

  it("mantém filtros válidos sem alteração", () => {
    for (const periodo of ["2026-01", "2026-09", "2026-10", "2026-12"]) {
      expect(mesRelatorio(periodo, "2026-10-10")).toBe(periodo);
    }
  });

  it("com filtro inválido, seleciona o mês do calendário operacional", () => {
    expect(mesRelatorio("2026-13", "2026-09-30")).toBe("2026-09");
    expect(mesRelatorio(null, "2026-10-01")).toBe("2026-10");
  });

  it("não aceita hoje impossível como referência financeira", () => {
    expect(() => mesRelatorio(null, "2026-02-30")).toThrow("DATA_CIVIL_INVALIDA");
  });
});
