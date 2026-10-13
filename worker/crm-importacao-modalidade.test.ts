import { describe, expect, it } from "vitest";
import { aplicarMapeamento } from "./crm-importacao";
import { PADRAO_CRM } from "./integracoes-registro";
import { normalizarDealRd } from "./rd-station-readonly";

function fixture(mapeamento: "auto" | "ignorar" | "deal:tipo-de-agendamento-presencial-ou-online") {
  const deal = {
    id: "negociacao-qa",
    pipeline_id: "funil-qa",
    total_price: 18000,
    created_at: "2026-10-01T10:00:00Z",
    custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Presencial" },
  };
  const snapshot = normalizarDealRd(deal)!;
  const map = { ...PADRAO_CRM.mapeamento, tipo_venda: mapeamento };
  const config = {
    ...PADRAO_CRM,
    mapeamento: map,
    funis: [{ pipelineId: "funil-qa", etapas: [], mapeamento: map }],
  };
  return aplicarMapeamento(snapshot, deal, undefined, config);
}

describe("funil RD — modalidade persistida somente quando configurada", () => {
  it("auto recebe Presencial do campo exato do RD", () => {
    expect(fixture("auto").tipo_venda).toBe("presencial");
  });
  it("fonte explícita lê o valor literal do RD sem alterar a configuração", () => {
    expect(fixture("deal:tipo-de-agendamento-presencial-ou-online").tipo_venda).toBe("Presencial");
  });
  it("respeita ignorar, sem sobrescrever decisão existente do operador", () => {
    expect(fixture("ignorar").tipo_venda).toBeNull();
  });
});
