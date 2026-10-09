import { describe, expect, it } from "vitest";
import { INTERVALO_MINIMO_CIRURGIA_PADRAO, intervaloMinimoCirurgia } from "./admin-agenda-central";

describe("intervaloMinimoCirurgia", () => {
  it("usa o valor configurado dentro dos limites do banco", () => {
    expect(intervaloMinimoCirurgia(120)).toBe(120);
    expect(intervaloMinimoCirurgia(0)).toBe(0);
    expect(intervaloMinimoCirurgia(365)).toBe(365);
  });

  it("volta ao padrão de 90 dias sem valor válido", () => {
    expect(INTERVALO_MINIMO_CIRURGIA_PADRAO).toBe(90);
    for (const valor of [null, undefined, -1, 366, 1.5, "abc"]) {
      expect(intervaloMinimoCirurgia(valor)).toBe(90);
    }
  });
});
