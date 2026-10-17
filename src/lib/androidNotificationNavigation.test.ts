import { describe, expect, it } from "vitest";
import { destinoFinanceiroPush } from "./androidNotificationNavigation";
const id = "01234567-89ab-4def-8abc-0123456789ab";
describe("abertura autenticada da parcela via push", () => {
  it("seleciona o modal da parcela quando ainda está em aberto", () => {
    expect(destinoFinanceiroPush(`?acao=pagar&parcelaId=${id}`, [{ id, status: "nao_pago" }]))
      .toEqual({ estado: "payment", id });
    expect(destinoFinanceiroPush(`?acao=comprovante&parcelaId=${id}`, [{ id, status: "rejeitado" }]))
      .toEqual({ estado: "upload", id });
  });
  it("nunca oferece nova cobrança ou upload para paga ou em conferência", () => {
    expect(destinoFinanceiroPush(`?acao=pagar&parcelaId=${id}`, [{ id, status: "pago" }]))
      .toEqual({ estado: "paid", id });
    expect(destinoFinanceiroPush(`?acao=comprovante&parcelaId=${id}`, [{ id, status: "pendente_confirmacao" }]))
      .toEqual({ estado: "review", id });
  });
  it("bloqueia identificador inválido ou ausente da conta", () => {
    expect(destinoFinanceiroPush("?acao=pagar&parcelaId=../admin", [])?.estado).toBe("invalid");
    expect(destinoFinanceiroPush(`?acao=pagar&parcelaId=${id}`, [])?.estado).toBe("not_found");
    expect(destinoFinanceiroPush(`?acao=excluir&parcelaId=${id}`, [])).toBeNull();
  });
  it("não abre cobrança para parcela cancelada ou estado desconhecido", () => {
    expect(destinoFinanceiroPush(`?acao=pagar&parcelaId=${id}`, [{ id, status: "cancelado" }]))
      .toEqual({ estado: "not_paid", id });
  });
  it("não mostra detalhes confirmados antes do financeiro validar", () => {
    expect(destinoFinanceiroPush(`?acao=detalhes&parcelaId=${id}`, [{ id, status: "nao_pago" }]))
      .toEqual({ estado: "not_paid", id });
  });
});
