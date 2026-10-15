import { describe, expect, it } from "vitest";
import { recebimentosValidados } from "./financeiro-relatorios-validados";

describe("valor recebido em relatórios financeiros", () => {
  const dados = [
    { id: "a", status_validacao: "validado", valor_recebido: 950.21, data_pagamento: "2026-10-08" },
    { id: "b", status_validacao: "rejeitado", valor_recebido: 700, data_pagamento: "2026-10-08" },
    { id: "c", status_validacao: "pendente", valor_recebido: 400, data_pagamento: "2026-10-08" },
    { id: "d", status_validacao: "validado", valor_recebido: 49.79, data_pagamento: "2026-10-09" },
  ];

  it("rejeitados e pendentes não compõem a soma de recebidos", () => {
    const total = recebimentosValidados(dados).reduce((s, r) => s + r.valor_recebido, 0);
    expect(total).toBeCloseTo(1000);
    expect(total).not.toBeCloseTo(2100);
  });

  it("mantém registros validados e suas datas/valores sem modificação", () => {
    const selecionados = recebimentosValidados(dados);
    expect(selecionados).toEqual([dados[0], dados[3]]);
  });

  it("não altera a lista original nem o resultado das filas de conferência", () => {
    const copia = [...dados];
    recebimentosValidados(dados);
    expect(dados).toEqual(copia);
    expect(dados).toHaveLength(4);
  });

  it("não aceita status ausente ou caixa diferente como comprovação financeira", () => {
    const r = recebimentosValidados([{ status_validacao: null }, { status_validacao: "VALIDADO" }, { status_validacao: "validado" }]);
    expect(r).toEqual([{ status_validacao: "validado" }]);
  });
});
