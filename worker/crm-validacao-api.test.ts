import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  autorizado: vi.fn(), rpc: vi.fn(), upsert: vi.fn(), credencial: vi.fn(), salvar: vi.fn(),
  gravarNegociacoes: vi.fn(), gravarContatos: vi.fn(),
}));
vi.mock("./cron-auth", () => ({ rotinaAgendadaAutorizada: mock.autorizado }));
vi.mock("./supabase", () => ({ createServiceSupabaseClient: () => ({ rpc: mock.rpc, from: () => ({ upsert: mock.upsert }) }) }));
vi.mock("./integrations-credenciais", () => ({ obterCredencialParaValidacao: mock.credencial, salvarCredencialInterna: mock.salvar }));
vi.mock("./crm-espelho", () => ({ gravarNegociacoes: mock.gravarNegociacoes, gravarContatos: mock.gravarContatos }));
vi.mock("./rd-station-readonly", () => ({
  arrayValue: (v: unknown) => Array.isArray(v) ? v : [],
  objectValue: (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? v : {},
  stringValue: (v: unknown) => typeof v === "string" ? v : "",
}));
import { validacaoCrmApi } from "./crm-validacao-api";

const env = {} as Parameters<typeof validacaoCrmApi>[1];
const request = (body: unknown = {}) => new Request("https://app.test/api/cron/integracoes/crm/validar", { method: "POST", body: JSON.stringify(body) });
const pagina = () => new Response(JSON.stringify({ data: [{ id: "abc", updated_at: new Date().toISOString() }] }), { status: 200 });

beforeEach(() => {
  vi.resetAllMocks();
  mock.autorizado.mockResolvedValue(true);
  mock.rpc.mockResolvedValue({ data: true, error: null });
  mock.upsert.mockResolvedValue({ error: null });
  mock.credencial.mockImplementation(async (_env, _provider, key) => `teste_${key}`);
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => pagina()));
});

describe("API de validação limitada do CRM", () => {
  it("rejeita token inválido antes de consultar ou escrever", async () => {
    mock.autorizado.mockResolvedValue(false);
    expect((await validacaoCrmApi(request(), env)).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled(); expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.gravarNegociacoes).not.toHaveBeenCalled();
  });
  it("executa dois GET com filtro incremental e grava só no espelho", async () => {
    const response = await validacaoCrmApi(request(), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, negociacoes: 1, contatos: 1, varreduraCompleta: false });
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url, init] of vi.mocked(fetch).mock.calls) {
      const parsed = new URL(String(url));
      expect(parsed.searchParams.get("page[size]")).toBe("5");
      const campo = parsed.pathname.endsWith("/deals") ? "updated_at" : "created_at";
      expect(parsed.searchParams.get(`sort[${campo}]`)).toBe("asc");
      expect(parsed.searchParams.get("filter")).toMatch(/^updated_at:>=\"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\"$/);
      expect(init?.method).toBe("GET");
    }
    expect(mock.gravarNegociacoes).toHaveBeenCalledOnce(); expect(mock.gravarContatos).toHaveBeenCalledOnce();
  });
  it("renova um token vencido uma vez e repete somente a leitura recusada", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "novo_teste", refresh_token: "refresh_teste", expires_in: 7200 })))
      .mockResolvedValueOnce(pagina()).mockResolvedValueOnce(pagina());
    expect((await validacaoCrmApi(request(), env)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(4);
    const oauth = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/oauth2/token"));
    expect(oauth).toHaveLength(1); expect(oauth[0][1]?.method).toBe("POST");
    expect(mock.salvar).toHaveBeenCalledTimes(3);
  });
  it("recusa filtro incompatível sem expandir para uma carga completa", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 422 }));
    const response = await validacaoCrmApi(request(), env);
    expect(response.status).toBe(503); expect(await response.json()).toMatchObject({ erro: "RD_INCREMENTAL_RECUSADO", varreduraCompleta: false });
    expect(fetch).toHaveBeenCalledOnce(); expect(mock.gravarNegociacoes).not.toHaveBeenCalled();
    expect(mock.upsert).not.toHaveBeenCalled();
  });
  it("detecta quando o provedor ignora o filtro de alteração", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "abc", updated_at: "2020-01-01T00:00:00Z" }] })));
    const response = await validacaoCrmApi(request(), env);
    expect(await response.json()).toMatchObject({ erro: "RD_FILTRO_INCREMENTAL_NAO_COMPROVADO" });
    expect(mock.gravarNegociacoes).not.toHaveBeenCalled();
  });
  it("identifica a falha por recurso sem repetir nem registrar dados do provedor", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(pagina()).mockResolvedValueOnce(new Response("interno", { status: 500 }));
    const response = await validacaoCrmApi(request(), env);
    expect(await response.json()).toEqual({ erro: "RD_CONTACTS_HTTP_500", varreduraCompleta: false });
    expect(fetch).toHaveBeenCalledTimes(2); expect(mock.gravarNegociacoes).not.toHaveBeenCalled();
  });
  it("período inválido não acessa o RD", async () => {
    const response = await validacaoCrmApi(request({ desde: "2020-01-01" }), env);
    expect(response.status).toBe(400); expect(fetch).not.toHaveBeenCalled();
  });
  it("permite leitura do monitoramento sem chamar o RD", async () => {
    mock.rpc.mockResolvedValueOnce({ data: { importacaoAtiva: false }, error: null });
    const response = await validacaoCrmApi(new Request("https://app.test/api/cron/integracoes/crm/validar"), env);
    expect(await response.json()).toEqual({ importacaoAtiva: false }); expect(fetch).not.toHaveBeenCalled();
  });
});
