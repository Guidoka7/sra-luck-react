import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  encaminhadas: [] as { url: string; method: string; body: any; cookie: string | null; origin: string | null }[],
  writes: [] as { table: string; value: any }[],
  respostaFinanceiro: { status: 200, body: { recebimento: { id: "rec-1", status_validacao: "rejeitado" } } as unknown },
}));

vi.mock("./admin-financeiro", () => ({
  adminFinanceiro: async (request: Request) => {
    state.encaminhadas.push({ url: request.url, method: request.method, body: await request.json(), cookie: request.headers.get("cookie"), origin: request.headers.get("origin") });
    return new Response(JSON.stringify(state.respostaFinanceiro.body), { status: state.respostaFinanceiro.status, headers: { "Content-Type": "application/json" } });
  },
}));
vi.mock("./session", () => ({ getCookie: () => "session", verificarTokenAdmin: async () => ({ adminId: "auth-staff" }) }));
vi.mock("./admin-auth", () => ({ PERMISSOES_ADMIN: {}, buscarColaboradorAdminAtivo: async () => ({ id: "colab-1" }), temPermissaoAdmin: () => true }));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    from: (table: string) => {
      const q: any = {
        select: () => q, eq: () => q, in: () => q, single: async () => ({ data: null, error: null }), maybeSingle: async () => ({ data: null, error: null }),
        update: (value: any) => { state.writes.push({ table, value }); return q; },
        insert: (value: any) => { state.writes.push({ table, value }); return q; },
        then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return q;
    },
  }),
}));

import { adminBoletosLegado } from "./admin-boletos-legado";
import { adminApi } from "./admin-api";

const env = { CLIENTE_SESSION_SECRET: "test-only-secret" } as any;
const req = (path: string, body: unknown, method = "PATCH") => new Request(`https://test.local${path}`, {
  method,
  headers: { "Content-Type": "application/json", cookie: "admin_session=abc", origin: "https://test.local" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  state.encaminhadas = [];
  state.writes = [];
  state.respostaFinanceiro = { status: 200, body: { recebimento: { id: "rec-1", status_validacao: "rejeitado" } } };
});

describe("SL-07: rotas legadas de baixa", () => {
  it("lote responde 410 e não grava nada (antes mesmo de casar com /:id)", async () => {
    const r = await adminApi(req("/api/admin/boletos/lote", { ids: ["a", "b"], status: "pago" }), env);
    expect(r?.status).toBe(410);
    expect(((await r!.json()) as any).codigo).toBe("ROTA_LEGADA_DESATIVADA");
    expect(state.writes).toEqual([]);
    expect(state.encaminhadas).toEqual([]);
  });

  it("confirmar não marca pago: 410 apontando para as rotas auditadas", async () => {
    const r = await adminApi(req("/api/admin/boletos/boleto-1", { acao: "confirmar" }), env);
    expect(r?.status).toBe(410);
    const body = await r!.json() as any;
    expect(body.rotasAuditadas).toEqual(["POST /api/admin/financeiro/validacoes/:id/confirmar", "POST /api/admin/financeiro/recebiveis/:id/baixa"]);
    expect(state.writes).toEqual([]);
  });

  it.each([{ status: "pago" }, { status: "qualquer" }, { acao: "baixar", status: "pago" }, {}])("status livre %j não é mais aceito", async (payload) => {
    const r = await adminBoletosLegado(req("/api/admin/boletos/boleto-1", payload), env, "/api/admin/boletos/boleto-1");
    expect(r?.status).toBe(410);
    expect(state.writes).toEqual([]);
  });

  it("rejeitar é encaminhado à validação auditada do Financeiro com motivo e chave de idempotência", async () => {
    const r = await adminApi(req("/api/admin/boletos/boleto%201", { acao: "rejeitar", observacoes: "Comprovante ilegível.", idempotencyKey: "chave-1" }), env);
    expect(r?.status).toBe(200);
    expect(state.encaminhadas).toEqual([{
      url: "https://test.local/api/admin/financeiro/validacoes/boleto%201/rejeitar",
      method: "POST",
      body: { observacao: "Comprovante ilegível.", idempotencyKey: "chave-1" },
      cookie: "admin_session=abc",
      origin: "https://test.local",
    }]);
    expect(state.writes).toEqual([]);
  });

  it("rejeitar sem chave gera uma chave própria; erros do Financeiro (ex.: não pendente) voltam como estão", async () => {
    state.respostaFinanceiro = { status: 409, body: { erro: "Comprovante não está pendente de validação." } };
    const r = await adminBoletosLegado(req("/api/admin/boletos/boleto-1", { acao: "rejeitar", observacoes: "x" }), env, "/api/admin/boletos/boleto-1");
    expect(r?.status).toBe(409);
    expect(state.encaminhadas[0].body.idempotencyKey).toMatch(/^legado-rejeitar:boleto-1:/);
  });

  it("não intercepta outros métodos nem outras rotas", async () => {
    expect(await adminBoletosLegado(req("/api/admin/boletos/boleto-1", {}, "POST"), env, "/api/admin/boletos/boleto-1")).toBeNull();
    expect(await adminBoletosLegado(req("/api/admin/boletos/boleto-1/comprovante", {}), env, "/api/admin/boletos/boleto-1/comprovante")).toBeNull();
  });
});
