import { describe, expect, it } from "vitest";
import { hrefTelefone } from "./contatoAtendimento";

describe("telefone de atendimento configurado", () => {
  it("gera o link discável a partir do texto salvo pela equipe", () => {
    expect(hrefTelefone("(61) 3333-4444")).toBe("tel:6133334444");
    expect(hrefTelefone("+55 61 99999-0000")).toBe("tel:+5561999990000");
    expect(hrefTelefone("0800 123 4567")).toBe("tel:08001234567");
  });

  it("esconde a ação quando não há telefone configurado", () => {
    expect(hrefTelefone(null)).toBeNull();
    expect(hrefTelefone(undefined)).toBeNull();
    expect(hrefTelefone("   ")).toBeNull();
    expect(hrefTelefone("a definir")).toBeNull();
  });
});