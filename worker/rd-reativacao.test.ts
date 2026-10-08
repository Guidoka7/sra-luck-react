import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "./supabase";
import { testarConexaoRdParaAtivacao } from "./rd-station-readonly";

const armazenamento = vi.hoisted(() => ({
  valores: {} as Record<string, string>,
  salvas: [] as Array<{ chave: string; valor: string }>,
}));

vi.mock("./integrations-credenciais", async (importOriginal) => {
  const original = await importOriginal<typeof import("./integrations-credenciais")>();
  return {
    ...original,
    obterCredencialParaValidacao: vi.fn(async (_env: unknown, provedor: string, chave: string) =>
      provedor === "rd_station" ? armazenamento.valores[chave] ?? null : null),
    salvarCredencialInterna: vi.fn(async (_env: unknown, provedor: string, chave: string, valor: string) => {
      if (provedor === "rd_station") armazenamento.salvas.push({ chave, valor });
    }),
  };
});

const env = {} as Env;

beforeEach(() => {
  armazenamento.valores = {
    access_token: "token-expirado",
    refresh_token: "refresh-atual",
    client_id: "client-valido",
    client_secret: "secret-valido",
  };
  armazenamento.salvas = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("reativação do RD após expiração do Access Token", () => {
  it("aceita um token ainda válido sem tentar renovação", async () => {
    const requisicoes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      requisicoes.push(url);
      return new Response("{}", { status: 200 });
    }));
    await expect(testarConexaoRdParaAtivacao(env)).resolves.toBeUndefined();
    expect(requisicoes).toHaveLength(1);
    expect(requisicoes[0]).toContain("/crm/v2/users?");
    expect(armazenamento.salvas).toHaveLength(0);
  });

  it("renova o token após HTTP 401 mesmo com a integração desativada", async () => {
    const urls: string[] = [];
    const autorizacoes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      urls.push(url);
      if (url.includes("/oauth2/token")) {
        const body = init.body as URLSearchParams;
        expect(body.get("grant_type")).toBe("refresh_token");
        expect(body.get("refresh_token")).toBe("refresh-atual");
        return new Response(JSON.stringify({
          access_token: "token-novo",
          refresh_token: "refresh-novo",
          expires_in: 7200,
        }), { status: 200 });
      }
      autorizacoes.push(new Headers(init.headers).get("Authorization") ?? "");
      return new Response("{}", { status: autorizacoes.length === 1 ? 401 : 200 });
    }));

    await expect(testarConexaoRdParaAtivacao(env)).resolves.toBeUndefined();
    expect(urls).toHaveLength(3);
    expect(autorizacoes).toEqual(["Bearer token-expirado", "Bearer token-novo"]);
    expect(armazenamento.salvas.map((s) => s.chave)).toEqual(["access_token", "refresh_token", "token_expires_at"]);
  });

  it("não autoriza reativação se OAuth rejeitar o refresh token", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      new Response("{}", { status: url.includes("/oauth2/token") ? 400 : 401 })
    ));
    await expect(testarConexaoRdParaAtivacao(env)).rejects.toThrow("RD_OAUTH_HTTP_400");
    expect(armazenamento.salvas).toHaveLength(0);
  });
});
