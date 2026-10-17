import { describe, expect, it } from "vitest";
import { definirBotoesAndroid } from "./android-notification-actions";
const parcelaId = "01234567-89ab-4def-8abc-0123456789ab";

describe("ações contextuais Android", () => {
  it("direciona cobranças de parcela identificada ao pagamento, sem pagar automaticamente", () => {
    expect(definirBotoesAndroid("parcela_atrasada", "pagamentos", parcelaId)).toEqual([
      { id: "pay", label: "Pagar agora" }, { id: "installments", label: "Ver parcelas" },
    ]);
    expect(definirBotoesAndroid("parcela_vencer", "parcelas", parcelaId)[0].id).toBe("pay");
  });
  it("sem parcela validada, oferece somente acesso ao financeiro", () => {
    expect(definirBotoesAndroid("parcela_atrasada", "pagamentos", "id-invalido")).toEqual([
      { id: "installments", label: "Ver parcelas" },
    ]);
  });
  it("não oferece cobrança de parcela paga e resolve comprovantes", () => {
    expect(definirBotoesAndroid("pagamento_confirmado", "parcelas", parcelaId)[0].id).toBe("payment_detail");
    expect(definirBotoesAndroid("comprovante_rejeitado", "parcelas", parcelaId)[0].id).toBe("upload_receipt");
    expect(definirBotoesAndroid("comprovante_recebido", "parcelas", parcelaId)[0].label).toBe("Acompanhar análise");
  });
  it("direciona avisos da agenda, jornada e clube ao módulo correto", () => {
    expect(definirBotoesAndroid("cirurgia_remarcada", "agenda")[0].id).toBe("schedule");
    expect(definirBotoesAndroid("previsao_liberacao", "jornada")[0].id).toBe("journey");
    expect(definirBotoesAndroid("clube_voucher_disponivel", "clube")[0].id).toBe("benefits");
    expect(definirBotoesAndroid("manual", "pagamentos")[0].id).toBe("installments");
    expect(definirBotoesAndroid("manual", "desconhecido")).toEqual([]);
  });
});
