import { describe, expect, it } from "vitest";
import { adicionarDiasUteis, diaUtilEmOuApos, diasUteisEntre, domingoDePascoa, ehDiaUtil, ehFeriado, feriadosDoAno, proximoDiaUtil } from "./diasUteis";

describe("calendário de feriados nacionais e bancários", () => {
  it("calcula o domingo de Páscoa", () => {
    expect(["2024", "2025", "2026", "2027", "2028", "2030"].map((ano) => domingoDePascoa(Number(ano))))
      .toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16", "2030-04-21"]);
  });

  it("lista os feriados de 2026, inclusive os móveis", () => {
    expect([...feriadosDoAno(2026).keys()].sort()).toEqual([
      "2026-01-01", "2026-02-16", "2026-02-17", "2026-04-03", "2026-04-21", "2026-05-01", "2026-06-04",
      "2026-09-07", "2026-10-12", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25",
    ]);
  });

  it("só trata 20/11 como feriado nacional a partir de 2024", () => {
    expect(ehFeriado("2023-11-20")).toBe(false);
    expect(ehFeriado("2024-11-20")).toBe(true);
  });

  it("não considera dia útil o fim de semana nem o feriado", () => {
    expect(ehDiaUtil("2026-10-09")).toBe(true); // sexta comum
    expect(ehDiaUtil("2026-10-10")).toBe(false); // sábado
    expect(ehDiaUtil("2026-10-12")).toBe(false); // segunda, Nossa Senhora Aparecida
    expect(ehDiaUtil("2026-02-18")).toBe(true); // Quarta-feira de Cinzas (os bancos abrem)
  });
});

describe("contagem de dias úteis", () => {
  it("pula fim de semana e feriado", () => {
    expect(proximoDiaUtil("2026-10-09")).toBe("2026-10-13"); // sexta → terça, porque 12/10 é feriado
    expect(diaUtilEmOuApos("2026-10-08")).toBe("2026-10-08");
    expect(diaUtilEmOuApos("2026-11-15")).toBe("2026-11-16");
    expect(adicionarDiasUteis("2026-11-13", 5)).toBe("2026-11-23"); // 20/11 não conta
    expect(adicionarDiasUteis("2026-11-13", 0)).toBe("2026-11-13");
  });

  it("conta os dias úteis entre duas datas", () => {
    expect(diasUteisEntre("2026-11-13", "2026-11-23")).toBe(5);
    expect(diasUteisEntre("2026-11-23", "2026-11-13")).toBe(0);
  });

  it("recusa data inválida", () => {
    expect(() => ehFeriado("2026-02-30")).toThrow("DATA_CIVIL_INVALIDA");
  });
});
