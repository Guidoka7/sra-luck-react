/**
 * Entrada da Vercel (api/index.ts → server/vercel-handler → worker/index.ts).
 *
 * A entrada Web Standard `fetch(request)` não recebe contexto: até 06/10/2026 o Worker recebia
 * `ctx` undefined e esperava dentro da requisição o que deveria rodar depois da resposta (webhook do
 * RD preso até 300 s; cron e sincronização manual no mesmo caminho). Aqui o contexto de requisição
 * da Vercel é simulado como o runtime faz (Symbol.for("@vercel/request-context")), e a entrada
 * precisa entregar o trabalho pesado ao waitUntil oficial (@vercel/functions).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";

const SEGREDO = "segredo-webhook-rd-teste-0123456789abcdef";
const CRON = "segredo-cron-teste-0123456789abcdef0123";
const estado = vi.hoisted(() => ({
  db: null as unknown,
  portao: null as Promise<void> | null,
  importarCrm: null as unknown as ReturnType<typeof import("vitest")["vi"]["fn"]>,
}));
vi.mock("./supabase", () => ({ createServiceSupabaseClient: () => estado.db }));
vi.mock("./integrations-credenciais", async (original) => {
  const valor = async (_e: unknown, _p: string, chave: string) => chave === "webhook_secret" ? "segredo-webhook-rd-teste-0123456789abcdef" : null;
  return { ...(await original<object>()), obterCredencial: vi.fn(valor), obterCredencialParaValidacao: vi.fn(valor) };
});
// Trabalho pesado que nunca termina sozinho: prova que a resposta não espera por ele.
vi.mock("./crm-espelho", async (original) => ({ ...(await original<object>()), carregarContatosDoEspelho: vi.fn(async () => { await estado.portao; return { executada: true, concluida: false, lidos: 0 }; }) }));
vi.mock("./crm-importacao", async (original) => {
  estado.importarCrm = vi.fn(async () => ({ ok: true, importacaoId: "imp-1", filtro: "", totalRd: 3, criadas: 1, atualizadas: 2, duplicadas: 0, clienteExistente: 0, ignoradas: 0, erros: 0 }));
  return { ...(await original<object>()), importarCrm: estado.importarCrm };
});
vi.mock("./session", async (original) => ({ ...(await original<object>()), verificarTokenAdmin: vi.fn(async (token: string | null) => token === "sessao-admin" ? { adminId: "admin-1" } : null) }));
vi.mock("./admin-auth", async (original) => ({ ...(await original<object>()), buscarColaboradorAdminAtivo: vi.fn(async () => ({ id: "admin-1", cargo: "administrativo", permissoes: [] })), temPermissaoAdmin: () => true }));

import api from "../api/index";
import { limparCacheConfig, PADRAO_CRM } from "./integracoes-registro";
import { rdStationReadonlyApi } from "./rd-station-readonly";

const SIMBOLO = Symbol.for("@vercel/request-context");
const global = globalThis as Record<symbol, unknown>;
let abrirPortao: () => void = () => undefined;
const emSegundoPlano: Promise<unknown>[] = [];
const waitUntil = vi.fn((p: Promise<unknown>) => { emSegundoPlano.push(p); });

function filaComPortao(inicial: Parameters<typeof bancoFalso>[0] = {}) {
  limparCacheConfig();
  const banco = bancoFalso(inicial);
  estado.db = {
    from: (banco.db as any).from,
    rpc: async (nome: string) => {
      if (nome === "integracao_fila_rd_reivindicar") { await estado.portao; return { data: [], error: null }; }
      return { data: nome === "integracao_tentar_trava" ? true : null, error: null };
    },
  };
  return banco;
}

beforeAll(async () => {
  process.env.CRON_SECRET = CRON;
  global[SIMBOLO] = { get: () => ({ waitUntil }) };
  // Carrega o handler uma vez (import dinâmico do Worker = cold start), fora do tempo medido.
  expect((await api.fetch(new Request("https://app.teste/api/health"))).status).toBe(200);
});
afterAll(() => {
  delete process.env.CRON_SECRET;
  delete global[SIMBOLO];
});
beforeEach(() => {
  estado.portao = new Promise<void>((r) => { abrirPortao = r; });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("rede bloqueada no teste"); }));
});
afterEach(async () => {
  abrirPortao();
  await Promise.allSettled(emSegundoPlano.splice(0));
  waitUntil.mockClear();
  vi.unstubAllGlobals();
});

const pendente = async (p: Promise<unknown>) => {
  let terminou = false;
  void p.then(() => { terminou = true; }, () => { terminou = true; });
  await new Promise((r) => setTimeout(r, 20));
  return !terminou;
};

describe("api/index.ts entrega o trabalho pesado ao waitUntil oficial da Vercel", () => {
  it("1/8. webhook do RD pela entrada da Vercel: 202 em menos de 1 s, evento salvo, processamento em segundo plano", async () => {
    const banco = filaComPortao();
    const corpo = JSON.stringify({ event_name: "crm_deal_updated", transaction_uuid: "tx-e2e", document: { id: "E2E1", updated_at: "2026-10-01T10:00:00Z" } });
    const inicio = performance.now();
    const resposta = await api.fetch(new Request("https://app.teste/api/integrations/rd-station/webhook", { method: "POST", headers: { "Content-Type": "application/json", "x-sra-luck-rd-key": SEGREDO }, body: corpo }));
    expect(resposta.status).toBe(202);
    expect(performance.now() - inicio).toBeLessThan(1000);
    expect(resposta.headers.get("X-Request-ID")).toMatch(/^[0-9a-f-]{36}$/);
    expect(banco.tabela("integracao_fila")).toHaveLength(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    // A drenagem segue presa (RD/banco "travados") e mesmo assim a requisição já terminou.
    expect(await pendente(emSegundoPlano[0])).toBe(true);
  });

  it("10a. cron de continuação do CRM responde na hora; a importação roda no waitUntil (antes: esperava até 300 s)", async () => {
    filaComPortao({ integracoes_config: [{ provedor: "rd_station", funcao: "importacao", config: { ...PADRAO_CRM, ativo: true }, versao: 1 }] });
    const resposta = await api.fetch(new Request("https://app.teste/api/cron/integracoes/crm", { method: "POST", headers: { Authorization: `Bearer ${CRON}` } }));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ crm: { agendada: true, processamento: "segundo_plano" } });
    expect(waitUntil).toHaveBeenCalled();
    expect(await pendente(emSegundoPlano[0])).toBe(true);
  });

  it("10a2. importação do RD desligada: a continuação do CRM não lê o RD nem o espelho (migration_126)", async () => {
    filaComPortao();
    const antes = waitUntil.mock.calls.length;
    const resposta = await api.fetch(new Request("https://app.teste/api/cron/integracoes/crm", { method: "POST", headers: { Authorization: `Bearer ${CRON}` } }));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ crm: { executada: false, motivo: "importacao_desligada" } });
    expect(waitUntil.mock.calls.length).toBe(antes);
  });

  it("10b. cron da fila do webhook: 202 na hora, rodada curta em segundo plano; sem segredo, 401", async () => {
    filaComPortao();
    const semSegredo = await api.fetch(new Request("https://app.teste/api/cron/integracoes/rd-webhooks", { method: "POST" }));
    expect(semSegredo.status).toBe(401);
    // SL-10: o User-Agent do Vercel Cron não é credencial, com ou sem CRON_SECRET na hospedagem.
    const soUserAgent = () => api.fetch(new Request("https://app.teste/api/cron/integracoes/rd-webhooks", { method: "POST", headers: { "User-Agent": "vercel-cron/1.0" } }));
    expect((await soUserAgent()).status).toBe(401);
    delete process.env.CRON_SECRET;
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const semCronSecret = await soUserAgent();
      expect(semCronSecret.status).toBe(503);
      expect(((await semCronSecret.json()) as { erro: string }).erro).toContain("CRON_SECRET");
    } finally {
      process.env.CRON_SECRET = CRON;
      aviso.mockRestore();
    }
    expect(waitUntil).not.toHaveBeenCalled();
    const resposta = await api.fetch(new Request("https://app.teste/api/cron/integracoes/rd-webhooks", { method: "POST", headers: { Authorization: `Bearer ${CRON}` } }));
    expect(resposta.status).toBe(202);
    expect(await resposta.json()).toMatchObject({ fila: { agendada: true, processamento: "segundo_plano" } });
    expect(await pendente(emSegundoPlano[0])).toBe(true);
  });

  it("10c. sincronização manual: rodada com orçamento curto (75 s), resposta com o resultado que a tela lê, mesmo com ctx", async () => {
    filaComPortao();
    const ctx = { waitUntil: vi.fn() };
    const r = await rdStationReadonlyApi(new Request("https://app.teste/api/admin/integrations/rd-station/sync", { method: "POST", headers: { Cookie: "admin_session=sessao-admin" } }), { CLIENTE_SESSION_SECRET: "s".repeat(32) } as never, ctx);
    expect(r?.status).toBe(200);
    expect(await r?.json()).toMatchObject({ totalRd: 3, criadas: 1, atualizadas: 2 });
    expect(estado.importarCrm).toHaveBeenCalledWith(expect.anything(), { origem: "manual", ator: "admin:admin-1" }, { orcamentoMs: 75_000 });
    // Nada pendurado no waitUntil: a sincronização manual não depende dele e não passa do orçamento.
    expect(ctx.waitUntil).not.toHaveBeenCalled();
  });
});
