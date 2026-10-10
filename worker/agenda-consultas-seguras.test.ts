import { describe, expect, it } from "vitest";
import { ocupacaoAgendaConfirmada } from "./agenda-consultas-seguras";

describe("consultas de capacidade para remarcação", () => {
  it("preserva zero vagas ocupadas apenas quando o banco confirmou count=0", () => {
    expect(ocupacaoAgendaConfirmada({ count: 0, error: null })).toBe(0);
  });
  it("preserva contagens válidas sem alterar as regras de lotação", () => {
    expect(ocupacaoAgendaConfirmada({ count: 2, error: null })).toBe(2);
    expect(ocupacaoAgendaConfirmada({ count: 200, error: null })).toBe(200);
  });
  it("não considera null como zero vagas ocupadas", () => {
    expect(ocupacaoAgendaConfirmada({ count: null, error: null })).toBeNull();
  });
  it("uma resposta com erro nunca é considerada autorizada", () => {
    expect(ocupacaoAgendaConfirmada({ count: 0, error: { message: "timeout" } })).toBeNull();
  });
  it("retornos negativos, NaN e fracionários são inválidos", () => {
    expect(ocupacaoAgendaConfirmada({ count: -1, error: null })).toBeNull();
    expect(ocupacaoAgendaConfirmada({ count: Number.NaN, error: null })).toBeNull();
    expect(ocupacaoAgendaConfirmada({ count: 1.5, error: null })).toBeNull();
  });
});
