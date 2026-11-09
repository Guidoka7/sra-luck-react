import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { integrationsApi } from "./integrations-core";
import { criarTokenSessao } from "./session";

// Checkout do cartão (Mercado Pago) a partir da aba Financeiro da cliente.
// Garante que a parcela com comprovante em análise (ou qualquer outra que não
// aceite pagamento) não gera um segundo checkout.

const state = vi.hoisted(() => ({ boleto: null as Record<string, unknown> | null }));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    from(table: string) {
      const query: any = new Proxy({}, { get(_t, key) {
        if (key === "then") return (resolve: any) => resolve({ data: null, error: null });
        if (key === "maybeSingle") return async () => ({ data: table === "boletos" ? state.boleto : null, error: null });
        return () => query;
      } });
      return query;
    },
  }),
}));

const env = { SUPABASE_URL: "https://test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-service-key", CLIENTE_SESSION_SECRET: "test-secret-for-mp-checkout-only", MERCADO_PAGO_ACCESS_TOKEN: "test-mp-token" } as any;
const boletoBase = { id: "boleto-1", cliente_id: "client-a", numero_parcela: 3, total_parcelas: 12, valor: 100, status: "nao_pago", data_vencimento: "2099-01-10", suspensa: false, arquivada: false, clientes: { financeiro_taxa_cartao: 5.4 } };

async function pedirCheckout() {
  const cookie = `cliente_session=${await criarTokenSessao("client-a", env.CLIENTE_SESSION_SECRET)}`;
  return integrationsApi(new Request("https://app.test/api/cliente/payments/mercado-pago/preference", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ boletoId: "boleto-1" }),
  }), env);
}

const fetchSpy = vi.fn(async () => Response.json({ id: "pref-1", init_point: "https://mp.test/checkout/pref-1" }));
beforeEach(() => {
  state.boleto = { ...boletoBase };
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

describe("checkout Mercado Pago da parcela", () => {
  it("cria o checkout para parcela em aberto", async () => {
    const response = await pedirCheckout();
    expect(response?.status).toBe(200);
    expect(await response!.json()).toEqual({ preferenceId: "pref-1", checkoutUrl: "https://mp.test/checkout/pref-1" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("recusa com 409 a parcela com comprovante em análise, sem chamar o Mercado Pago", async () => {
    state.boleto = { ...boletoBase, status: "pendente_confirmacao" };
    const response = await pedirCheckout();
    expect(response?.status).toBe(409);
    const corpo = await response!.json() as { erro: string };
    expect(corpo).toMatchObject({ codigo: "PARCELA_NAO_PAGAVEL", motivo: "em_analise" });
    expect(corpo.erro).toMatch(/em análise/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "pago" }, "paga"],
    [{ suspensa: true }, "suspensa"],
    [{ arquivada: true }, "arquivada"],
    [{ status: "desconhecido" }, "indisponivel"],
  ])("recusa com 409 parcela que não aceita pagamento (%j)", async (ajuste, motivo) => {
    state.boleto = { ...boletoBase, ...ajuste };
    const response = await pedirCheckout();
    expect(response?.status).toBe(409);
    expect(await response!.json()).toMatchObject({ motivo });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("aceita o pagamento da parcela com comprovante recusado", async () => {
    state.boleto = { ...boletoBase, status: "rejeitado" };
    expect((await pedirCheckout())?.status).toBe(200);
  });
});