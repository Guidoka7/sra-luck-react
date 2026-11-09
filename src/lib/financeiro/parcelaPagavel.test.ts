import { describe, expect, it } from "vitest";
import { MENSAGEM_BLOQUEIO_PAGAMENTO, motivoBloqueioPagamento } from "./parcelaPagavel";

describe("motivoBloqueioPagamento", () => {
  it("aceita pagamento de parcela em aberto ou com comprovante recusado", () => {
    expect(motivoBloqueioPagamento({ status: "nao_pago" })).toBeNull();
    expect(motivoBloqueioPagamento({ status: "rejeitado", suspensa: false, arquivada: false })).toBeNull();
  });

  it("bloqueia a parcela com comprovante em análise para não cobrar duas vezes", () => {
    expect(motivoBloqueioPagamento({ status: "pendente_confirmacao" })).toBe("em_analise");
    expect(MENSAGEM_BLOQUEIO_PAGAMENTO.em_analise).toMatch(/em análise/);
  });

  it("bloqueia parcela paga, suspensa ou de plano arquivado", () => {
    expect(motivoBloqueioPagamento({ status: "pago" })).toBe("paga");
    expect(motivoBloqueioPagamento({ status: "nao_pago", suspensa: true })).toBe("suspensa");
    expect(motivoBloqueioPagamento({ status: "nao_pago", arquivada: true })).toBe("arquivada");
    expect(motivoBloqueioPagamento({ status: "pago", arquivada: true })).toBe("arquivada");
  });

  it("falha fechado para status ausente ou desconhecido", () => {
    expect(motivoBloqueioPagamento({ status: null })).toBe("indisponivel");
    expect(motivoBloqueioPagamento({ status: undefined })).toBe("indisponivel");
    expect(motivoBloqueioPagamento({ status: "cancelado" })).toBe("indisponivel");
  });
});