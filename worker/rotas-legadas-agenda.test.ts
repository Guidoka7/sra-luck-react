import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ ops: [] as { table: string; op: string; value?: unknown }[], rpcs: [] as string[] }));

vi.mock("./session", () => ({ ADMIN_COOKIE_NAME: "admin_session", getCookie: () => "session", verificarTokenAdmin: async () => ({ adminId: "auth-staff" }) }));
vi.mock("./admin-auth", () => ({
  PERMISSOES_ADMIN: new Proxy({}, { get: (_t, p) => String(p) }),
  exigirAdmin: async () => null,
  buscarColaboradorAdminAtivo: async () => ({ id: "colab-1" }),
  temPermissaoAdmin: () => true,
}));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    rpc: async (nome: string) => { state.rpcs.push(nome); return { data: null, error: null }; },
    from: (table: string) => {
      const q: any = {
        select: () => q, eq: () => q, neq: () => q, in: () => q, order: () => q, limit: () => q, range: () => q, not: () => q, gte: () => q, lt: () => q, lte: () => q,
        update: (value: unknown) => { state.ops.push({ table, op: "update", value }); return q; },
        insert: (value: unknown) => { state.ops.push({ table, op: "insert", value }); return q; },
        delete: () => { state.ops.push({ table, op: "delete" }); return q; },
        single: async () => ({ data: { id: "x", status: "pendente", tipo: "cirurgia", agendamento_id: "ag-1", data_solicitada: "2027-01-10" }, error: null }),
        maybeSingle: async () => ({ data: { id: "x", status: "pendente", tipo: "cirurgia", agendamento_id: "ag-1", data_solicitada: "2027-01-10", termos_assinados_em: "2026-10-01T12:00:00Z", clientes: { custeio_confirmado_em: "2026-10-02T12:00:00Z" } }, error: null }),
        then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return q;
    },
  }),
}));

import { adminSurgeryFlow } from "./admin-surgery-flow";
import { adminFinance } from "./admin-finance";
import { adminApi } from "./admin-api";

const env = { CLIENTE_SESSION_SECRET: "test-only-secret" } as any;
const req = (path: string, method: string, body?: unknown) => new Request(`https://test.local${path}`, {
  method,
  headers: { "Content-Type": "application/json", origin: "https://test.local" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

async function esperar410(resposta: Response | null, rota: string) {
  expect(resposta?.status).toBe(410);
  const body = await resposta!.json() as any;
  expect(body.codigo).toBe("ROTA_LEGADA_DESATIVADA");
  expect(body.rotasAuditadas).toContain(rota);
  expect(state.rpcs).toEqual([]);
  expect(state.ops.filter((o) => o.op !== "select")).toEqual([]);
}

beforeEach(() => { state.ops = []; state.rpcs = []; });

describe("SL-09: linha antiga da agenda cirúrgica", () => {
  it("/ciclo não marca mais quitação como paga sem baixa", async () => {
    await esperar410(await adminSurgeryFlow(req("/api/admin/agendamentos/ag-1/ciclo", "PATCH", { custeioConfirmado: true }), env), "POST /api/admin/central/quitacao");
  });

  it("/previsao não chama mais agendar_cirurgia_data", async () => {
    await esperar410(await adminSurgeryFlow(req("/api/admin/agendamentos/ag-1/previsao", "PATCH", { previsaoLiberacaoFinanceira: "2027-01-10" }), env), "POST /api/admin/central/cirurgia/agendar");
  });

  it("PATCH de solicitações de liberação financeira não define mais a data cirúrgica", async () => {
    await esperar410(await adminFinance(req("/api/admin/solicitacoes-liberacao-financeira", "PATCH", { id: "x", dataLiberacaoFinanceira: "2027-01-10" }), env), "POST /api/admin/central/cirurgia/agendar");
  });

  it("aprovação de remarcação não usa a regra antiga nem grava sem trava", async () => {
    await esperar410(await adminApi(req("/api/admin/remarcacoes", "POST", { id: "x", acao: "aprovar" }), env), "POST /api/admin/central/termos/reagendar");
  });

  it("DELETE de data da agenda não apaga mais agendamentos em cascata", async () => {
    await esperar410(await adminApi(req("/api/admin/datas/data-1", "DELETE"), env), "POST /api/admin/central/termos/data");
  });

  it("PATCH de data (status/vagas) continua como antes", async () => {
    const r = await adminApi(req("/api/admin/datas/data-1", "PATCH", { vagasTotais: 3 }), env);
    expect(r?.status).toBe(200);
    expect(state.ops).toEqual([{ table: "datas", op: "update", value: { vagas_totais: 3 } }]);
  });

  it("leituras da linha antiga continuam respondendo", async () => {
    expect((await adminApi(req("/api/admin/remarcacoes", "GET"), env))?.status).toBe(200);
    expect((await adminSurgeryFlow(req("/api/admin/cirurgias-confirmadas", "GET"), env))?.status).toBe(200);
  });
});
