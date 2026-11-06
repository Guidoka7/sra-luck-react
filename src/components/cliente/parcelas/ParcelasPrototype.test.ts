import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnaliseSheet, ParcelasNaoCadastradas, contratoQuitado, interpretarCheckoutCartao, resumoParcelas } from "./ParcelasPrototype";

const emAnalise = {
  id: "boleto-1", numero_parcela: 4, total_parcelas: 12, valor: 250, data_vencimento: "2026-11-10",
  status: "pendente_confirmacao" as const, data_pagamento: null, comprovante_url: "cliente/boleto-1/a.pdf", boleto_url: "carnes/x.pdf",
};

describe("parcela com comprovante em análise", () => {
  const html = renderToStaticMarkup(createElement(AnaliseSheet, { boleto: emAnalise, onClose: () => undefined, onSubstituir: () => undefined }));

  it("explica a análise sem oferecer formas de pagamento", () => {
    expect(html).toContain("Comprovante em análise");
    expect(html).toContain("Em análise");
    expect(html).toContain("não é preciso pagar esta parcela de novo");
    expect(html).not.toContain("Como deseja pagar");
    expect(html).not.toContain("PIX");
    expect(html).not.toContain("Cartão de crédito");
    expect(html).not.toContain("Visualizar boleto");
    expect(html).not.toContain("Pagar parcela");
  });

  it("mantém a troca do comprovante enviado", () => {
    expect(html).toContain("substituir comprovante");
  });
});

describe("contrato sem parcelas cadastradas", () => {
  it("não é tratado como quitado", () => {
    expect(contratoQuitado([])).toBe(false);
    expect(contratoQuitado([{ status: "pago" }, { status: "pago" }])).toBe(true);
    expect(contratoQuitado([{ status: "pago" }, { status: "pendente_confirmacao" }])).toBe(false);
  });

  it("mostra um estado neutro, sem plano nem contagem inventados", () => {
    const texto = renderToStaticMarkup(createElement(ParcelasNaoCadastradas)).replace(/<[^>]+>/g, " ");
    expect(texto).toContain("Suas parcelas ainda não foram cadastradas");
    expect(texto).not.toMatch(/quitado/i);
    expect(texto).not.toMatch(/\d+\/\d+|Plano \d+x/);
  });

  it("usa um resumo neutro no cabeçalho da aba Financeiro", () => {
    expect(resumoParcelas([])).toBe("Suas parcelas ainda não foram cadastradas.");
    expect(resumoParcelas([{ ...emAnalise, status: "pago" }])).toMatch(/quitado/);
  });
});

describe("resposta do checkout do cartão", () => {
  it("abre o checkout quando o Worker devolve a URL", () => {
    expect(interpretarCheckoutCartao(200, { checkoutUrl: "https://mp.test/x" })).toEqual({ tipo: "checkout", url: "https://mp.test/x" });
  });

  it("trata o 409 de comprovante em análise como estado informativo, não como erro", () => {
    expect(interpretarCheckoutCartao(409, { erro: "Em análise.", motivo: "em_analise" })).toEqual({ tipo: "em_analise", mensagem: "Em análise." });
    expect(interpretarCheckoutCartao(409, { motivo: "em_analise" }).tipo).toBe("em_analise");
  });

  it("repassa a mensagem do Worker para os demais bloqueios", () => {
    expect(interpretarCheckoutCartao(409, { erro: "Essa parcela está suspensa e não pode ser paga agora.", motivo: "suspensa" }))
      .toEqual({ tipo: "bloqueada", mensagem: "Essa parcela está suspensa e não pode ser paga agora." });
    expect(interpretarCheckoutCartao(409, null).tipo).toBe("bloqueada");
  });

  it("mantém erro genérico para falha do provedor ou resposta sem URL", () => {
    expect(interpretarCheckoutCartao(502, { erro: "Não foi possível abrir o pagamento por cartão." }).tipo).toBe("erro");
    expect(interpretarCheckoutCartao(200, {})).toEqual({ tipo: "erro", mensagem: "Não foi possível abrir o pagamento por cartão." });
  });
});