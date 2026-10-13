import { describe, expect, it } from "vitest";
import { assertRdCommercialReadOnly, listarDealsPorPeriodos, normalizarDealRd, snapshotUpdatePreservandoLocal } from "./rd-station-readonly";

describe("paginação acima de 10 mil por filtro", () => {
  it("divide a faixa de criação sem sobrepor fronteiras", async () => {
    const filtros: string[] = [];
    const ler = async (filtro: string) => {
      filtros.push(filtro);
      if (filtro.includes('created_at:>="2026-01-01 00:00:00"') && filtro.includes('created_at:<"2026-01-03 00:00:00"')) throw new Error("RD_RESULT_LIMIT_10000");
      return [{ id: filtro.includes('created_at:<"2026-01-02 00:00:00"') ? "antes" : "depois" }];
    };
    const resultado = await listarDealsPorPeriodos("pipeline_id:abc", ler, Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 3));
    expect(resultado.map((d) => d.id)).toEqual(["antes", "depois"]);
    expect(filtros[1]).toContain('created_at:<"2026-01-02 00:00:00"');
    expect(filtros[2]).toContain('created_at:>="2026-01-02 00:00:00"');
  });

  it("não converte falhas do RD em leitura completa", async () => {
    await expect(listarDealsPorPeriodos("pipeline_id:abc", async () => { throw new Error("RD_HTTP_400"); })).rejects.toThrow("RD_HTTP_400");
  });
});

describe("RD Station CRM — barreira comercial somente leitura", () => {
  it("permite GET", () => {
    expect(() => assertRdCommercialReadOnly("GET")).not.toThrow();
  });

  it.each(["POST", "PATCH", "PUT", "DELETE"])("bloqueia %s em recursos comerciais", (method) => {
    expect(() => assertRdCommercialReadOnly(method)).toThrow("RD_COMMERCIAL_WRITE_FORBIDDEN");
  });
});

describe("RD Station CRM — normalização e separação snapshot/local", () => {
  const deal = {
    id: "deal-123",
    status: "won",
    contact_id: "contact-1",
    campaign_id: "campaign-1",
    source_id: "source-1",
    owner_id: "user-1",
    pipeline_id: "pipeline-1",
    stage_id: "stage-1",
    total_price: 25000,
    created_at: "2026-09-01T12:00:00Z",
    updated_at: "2026-09-14T12:00:00Z",
    custom_fields: [
      { label: "Quantidade parcelas", value: "36" },
      { label: "Valor parcela", value: "900,00" },
    ],
  };

  const snapshot = normalizarDealRd(deal, {
    contatos: new Map([["contact-1", { id: "contact-1", name: "Maria RD", email: "maria@example.com", phone: "61999999999", cpf: "123.456.789-00" }]]),
    campanhas: new Map([["campaign-1", { id: "campaign-1", name: "Campanha RD" }]]),
    fontes: new Map([["source-1", { id: "source-1", name: "Instagram" }]]),
    usuarios: new Map([["user-1", { id: "user-1", name: "Vendedora RD" }]]),
  });

  it("normaliza negócio ganho e preserva IDs externos", () => {
    expect(snapshot).not.toBeNull();
    expect(snapshot).toMatchObject({
      rdStationId: "deal-123",
      rdContactId: "contact-1",
      rdCampaignId: "campaign-1",
      rdSourceId: "source-1",
      rdOwnerId: "user-1",
      rdPipelineId: "pipeline-1",
      rdStageId: "stage-1",
      rdStatus: "won",
      nomeOriginal: "Maria RD",
      emailOriginal: "maria@example.com",
      campanhaOriginal: "Campanha RD",
      origemOriginal: "Instagram",
      vendedoraOriginal: "Vendedora RD",
      valorOriginal: 25000,
    });
  });

  it("atualização posterior do RD produz somente campos externos/snapshot", () => {
    expect(snapshot).not.toBeNull();
    const patch = snapshotUpdatePreservandoLocal(snapshot!);
    expect(patch.rd_nome_original).toBe("Maria RD");
    expect(patch.rd_campanha_original).toBe("Campanha RD");
    expect(patch.rd_snapshot).toEqual(deal);
    expect(patch.payload_original).toEqual(deal);

    const chaves = Object.keys(patch);
    expect(chaves).not.toContain("nome_completo");
    expect(chaves).not.toContain("telefone");
    expect(chaves).not.toContain("email");
    expect(chaves).not.toContain("campanha_local");
    expect(chaves).not.toContain("origem_venda");
    expect(chaves).not.toContain("vendedora_responsavel");
    expect(chaves).not.toContain("valor_contrato");
  });

  it("recusa payload sem ID de negócio", () => {
    expect(normalizarDealRd({ status: "won" })).toBeNull();
  });
});

describe("RD Station — tipo de agendamento real (presencial/online)", () => {
  it.each([
    ["Online", "online"],
    ["Presencial", "presencial"],
    ["On-line", "online"],
    ["Agendamento Presencial", "presencial"],
  ])("extrai o campo literal do RD %s sem depender do funil", (raw, expected) => {
    const snapshot = normalizarDealRd({
      id: "deal-modalidade-qa",
      created_at: "2026-09-10T10:00:00Z",
      custom_fields: { "tipo-de-agendamento-presencial-ou-online": raw },
    });
    expect(snapshot?.tipoVendaOriginal).toBe(expected);
  });

  it("não inventa tipo de agendamento quando o campo RD está ausente ou nulo", () => {
    const missing = normalizarDealRd({ id: "sem-campo", custom_fields: {} });
    const nullValue = normalizarDealRd({ id: "valor-nulo", custom_fields: { "tipo-de-agendamento-presencial-ou-online": null } });
    expect(missing?.tipoVendaOriginal).toBeNull();
    expect(nullValue?.tipoVendaOriginal).toBeNull();
  });

  it("não traduz texto ambíguo em Online ou Presencial", () => {
    const deal = normalizarDealRd({ id: "ambiguo", custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Online ou Presencial" } });
    expect(deal?.tipoVendaOriginal).toBeNull();
  });

  it("preserva compatibilidade com campo genérico anterior quando o específico está ausente", () => {
    const deal = normalizarDealRd({ id: "legado", custom_fields: { modalidade: "Telefone" } });
    expect(deal?.tipoVendaOriginal).toBe("Telefone");
  });
});

describe("limite do RD (120/min)", () => {
  it("Retry-After em segundos ou data; sem cabeçalho, espera prudente; teto de 30 s", async () => {
    const { esperaDoRetryAfter } = await import("./rd-station-readonly");
    expect(esperaDoRetryAfter("7")).toBe(7000);
    expect(esperaDoRetryAfter(null)).toBe(5000);
    expect(esperaDoRetryAfter("600")).toBe(30000);
    expect(esperaDoRetryAfter("0")).toBe(1000);
  });
});
