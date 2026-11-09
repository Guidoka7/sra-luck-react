import { describe, expect, it } from "vitest";
import { mensagemProgresso } from "./PagamentoProgressBar";

const base = { porcentagem: 60, pagas: 6, total: 10, necessario: 60, atingiu: true, liberacaoSolicitada: false };

describe("acompanhamento do percentual mínimo", () => {
  it("não diz que a agenda está liberada só pelo percentual", () => {
    for (const caso of [base, { ...base, liberacaoSolicitada: true }, { ...base, porcentagem: 100, pagas: 10 }]) {
      expect(mensagemProgresso(caso)).not.toMatch(/agenda (já )?está liberada|desbloqueou/i);
    }
  });

  it("aponta a solicitação da liberação financeira como próximo passo", () => {
    expect(mensagemProgresso(base)).toBe("✨ Você atingiu o percentual mínimo de parcelas pagas (60%). Próximo passo: solicitar a liberação financeira na aba Agenda. Faltam 4 parcelas para quitar o contrato.");
  });

  it("depois da solicitação, orienta a acompanhar as próximas etapas", () => {
    expect(mensagemProgresso({ ...base, liberacaoSolicitada: true })).toContain("Sua liberação financeira já foi solicitada");
  });

  it("usa o singular quando falta uma parcela", () => {
    const texto = mensagemProgresso({ ...base, porcentagem: 90, pagas: 9 });
    expect(texto).toContain("Falta 1 parcela para quitar o contrato.");
    expect(texto).not.toContain("1 parcelas");
  });

  it("antes do mínimo, informa o percentual que libera a solicitação", () => {
    expect(mensagemProgresso({ ...base, porcentagem: 30, pagas: 3, atingiu: false })).toContain("São necessários 60% para solicitar a liberação financeira");
  });
});