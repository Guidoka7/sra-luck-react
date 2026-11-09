import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleClienteBoletos } from "./client-boletos";
import { criarTokenSessao } from "./session";

// GET /api/cliente/boletos: o app nunca deve receber um plano inventado.

const state = vi.hoisted(() => ({
  cliente: null as Record<string, unknown> | null,
  boletos: [] as Record<string, unknown>[],
}));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    from(table: string) {
      const resultado = () => (table === "clientes" ? { data: state.cliente, error: null } : { data: state.boletos, error: null });
      const query: any = new Proxy({}, { get(_t, key) {
        if (key === "then") return (resolve: any) => resolve(resultado());
        if (key === "single" || key === "maybeSingle") return async () => resultado();
        return () => query;
      } });
      return query;
    },
    rpc: async (nome: string) => ({ data: nome === "porcentagem_pagamento" ? 0 : false, error: null }),
  }),
}));

const env = { SUPABASE_URL: "https://test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-service-key", CLIENTE_SESSION_SECRET: "test-secret-for-client-boletos-only" } as any;
const clienteBase = { id: "client-a", quantidade_parcelas: null, status_revisao_financeira: null, data_atingiu_percentual: null, observacao_revisao_financeira: null };

async function listar() {
  const cookie = `cliente_session=${await criarTokenSessao("client-a", env.CLIENTE_SESSION_SECRET)}`;
  const response = await handleClienteBoletos(new Request("https://app.test/api/cliente/boletos", { headers: { cookie } }), env);
  expect(response.status).toBe(200);
  return response.json() as Promise<{ quantidade_parcelas: number | null; boletos: unknown[] }>;
}

beforeEach(() => {
  state.cliente = { ...clienteBase };
  state.boletos = [];
});

describe("quantidade de parcelas devolvida ao app da cliente", () => {
  it("é null quando o contrato não tem plano nem parcelas (antes virava 12)", async () => {
    expect(await listar()).toMatchObject({ quantidade_parcelas: null, boletos: [] });
  });

  it("usa o total das parcelas lançadas quando o cadastro ainda não tem a quantidade", async () => {
    state.boletos = [{ id: "b1", numero_parcela: 1, total_parcelas: 24, valor: "100", status: "nao_pago" }];
    expect((await listar()).quantidade_parcelas).toBe(24);
  });

  it("prefere a quantidade do cadastro", async () => {
    state.cliente = { ...clienteBase, quantidade_parcelas: 18 };
    state.boletos = [{ id: "b1", numero_parcela: 1, total_parcelas: 24, valor: "100", status: "nao_pago" }];
    expect((await listar()).quantidade_parcelas).toBe(18);
  });
});