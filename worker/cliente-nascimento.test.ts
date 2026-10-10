import { describe, expect, it } from "vitest";
import { normalizarDataNascimento } from "./cliente-nascimento";

describe("validação de nascimento no login da cliente", () => {
  it("preserva os dois formatos brasileiros e o formato ISO já aceitos", () => {
    expect(normalizarDataNascimento("29/02/2024")).toBe("2024-02-29");
    expect(normalizarDataNascimento("29-02-2024")).toBe("2024-02-29");
    expect(normalizarDataNascimento(" 2024-02-29 ")).toBe("2024-02-29");
  });
  it("rejeita datas inexistentes sem consultar o cadastro", () => {
    for (const value of ["31/04/2026", "30/02/2026", "2026-02-30", "29/02/2025", "00/01/2026", "01/13/2026", "2026-00-01", "2026-10-00"]) {
      expect(normalizarDataNascimento(value)).toBe("");
    }
  });
  it("rejeita lixo e formatos não suportados sem alterar a regra de login", () => {
    for (const value of ["", "abc", "1/1/2026", "2026-1-1", "2026-10-10T00:00:00Z", "31/12/2026 e mais"]) {
      expect(normalizarDataNascimento(value)).toBe("");
    }
  });
  it("conserva anos bissextos reais", () => {
    expect(normalizarDataNascimento("29/02/2000")).toBe("2000-02-29");
    expect(normalizarDataNascimento("29/02/1900")).toBe("");
  });
});
