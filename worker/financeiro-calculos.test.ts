import { describe, expect, it } from "vitest";
import { indiceRecebimentos, realizacaoDaParcela } from "./financeiro-calculos";

type Rec = { boleto_id?: string | null; status_validacao: string; created_at: string; valor_recebido?: number; data_pagamento?: string };

describe("prioridade de recebimentos no Financeiro", () => {
  const validado: Rec = { boleto_id: "parcela-A", status_validacao: "validado", created_at: "2026-10-01T12:00:00Z", valor_recebido: 502.15, data_pagamento: "2026-10-01" };
  const pendente: Rec = { boleto_id: "parcela-A", status_validacao: "pendente", created_at: "2026-10-08T12:00:00Z", valor_recebido: 600, data_pagamento: "2026-10-08" };

  it("não substitui baixa validada por comprovante posterior ainda pendente", () => {
    for (const lista of [[validado, pendente], [pendente, validado]]) {
      const escolhido = indiceRecebimentos(lista).get("parcela-A");
      expect(escolhido).toBe(validado);
      expect(realizacaoDaParcela({ status: "pago", valor: 500, data_pagamento: "2026-10-01" }, escolhido)).toEqual({ data: "2026-10-01", valor: 502.15 });
    }
  });

  it("não substitui baixa validada por rejeição posterior", () => {
    const rejeitado: Rec = { boleto_id: "parcela-A", status_validacao: "rejeitado", created_at: "2026-10-09T12:00:00Z" };
    expect(indiceRecebimentos([validado, rejeitado]).get("parcela-A")).toBe(validado);
  });

  it("entre dois validados, escolhe o mais recente sem depender da ordem", () => {
    const segundo: Rec = { boleto_id: "parcela-A", status_validacao: "validado", created_at: "2026-10-03T12:00:00Z", valor_recebido: 505 };
    expect(indiceRecebimentos([segundo, validado]).get("parcela-A")).toBe(segundo);
    expect(indiceRecebimentos([validado, segundo]).get("parcela-A")).toBe(segundo);
  });

  it("sem validado, escolhe o pendente mais recente", () => {
    const antigo: Rec = { boleto_id: "parcela-B", status_validacao: "pendente", created_at: "2026-09-30T12:00:00Z" };
    const novo: Rec = { boleto_id: "parcela-B", status_validacao: "pendente", created_at: "2026-10-02T12:00:00Z" };
    expect(indiceRecebimentos([novo, antigo]).get("parcela-B")).toBe(novo);
  });

  it("ignora lançamentos sem boleto_id, em vez de agrupá-los na chave vazia", () => {
    const mapa = indiceRecebimentos([{ status_validacao: "pendente", created_at: "2026-10-01T12:00:00Z" }, { boleto_id: null, status_validacao: "validado", created_at: "2026-10-02T12:00:00Z" }]);
    expect(mapa.size).toBe(0);
  });

  it("datas inválidas não assumem prioridade sobre lançamentos datados", () => {
    const invalido: Rec = { boleto_id: "parcela-C", status_validacao: "pendente", created_at: "não é uma data" };
    const datado: Rec = { boleto_id: "parcela-C", status_validacao: "pendente", created_at: "2026-10-01T12:00:00Z" };
    expect(indiceRecebimentos([invalido, datado]).get("parcela-C")).toBe(datado);
    expect(indiceRecebimentos([datado, invalido]).get("parcela-C")).toBe(datado);
  });
});
