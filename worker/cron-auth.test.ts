import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MENSAGEM_CRON_SECRET_AUSENTE, recusaRotinaAgendada, rotinaAutorizada, segredosIguais } from "./cron-auth";
import { adminNotificacoes } from "./admin-notificacoes";
import { fraseDoDiaApi } from "./frase-do-dia";
import type { Env } from "./supabase";

const CRON = "segredo-cron-teste-0123456789abcdef0123";
const COFRE = "segredo-do-cofre-0123456789abcdef-0123456789";
const UA = { "user-agent": "vercel-cron/1.0" };

const req = (headers: Record<string, string> = {}, caminho = "/api/cron/notificacoes-financeiras") =>
  new Request(`https://app.teste${caminho}`, { method: "POST", headers });
/** RPC do cofre: confirma só o token do cofre; registra se foi chamada. */
const cofre = () => {
  const chamadas: string[] = [];
  return { chamadas, db: { rpc: async (_fn: string, args: Record<string, unknown>) => { chamadas.push(String(args.p_token)); return { data: args.p_token === COFRE, error: null }; } } };
};

afterEach(() => vi.restoreAllMocks());

describe("rotinas agendadas: fail-closed, sem User-Agent (SL-10)", () => {
  it("compara segredos em tempo constante e recusa tamanhos diferentes", () => {
    expect(segredosIguais("abc", "abc")).toBe(true);
    expect(segredosIguais("abc", "abd")).toBe(false);
    expect(segredosIguais("abc", "abcd")).toBe(false);
  });

  it("User-Agent do Vercel Cron sozinho é recusado com CRON_SECRET (401) e sem ele (503)", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { db, chamadas } = cofre();

    const comSegredo = await recusaRotinaAgendada(req(UA), { CRON_SECRET: CRON } as Env, db);
    expect(comSegredo?.status).toBe(401);
    expect(await comSegredo!.json()).toEqual({ erro: "Rotina não autorizada." });

    const semSegredo = await recusaRotinaAgendada(req(UA), {} as Env, db);
    expect(semSegredo?.status).toBe(503);
    expect(await semSegredo!.json()).toEqual({ erro: MENSAGEM_CRON_SECRET_AUSENTE });
    // Sem Bearer longo, o cofre nem é consultado.
    expect(chamadas).toEqual([]);
    // O aviso diz o que falta, sem segredo nem cabeçalho.
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(String(aviso.mock.calls[0][0])).toContain("CRON_SECRET não configurado");
    expect(String(aviso.mock.calls[0][0])).not.toContain("vercel-cron");

    expect(rotinaAutorizada(req(UA), {} as Env)).toBe(false);
    expect(rotinaAutorizada(req(UA), { CRON_SECRET: CRON } as Env)).toBe(false);
  });

  it("aceita o Bearer CRON_SECRET; Bearer errado é 401", async () => {
    const { db } = cofre();
    const env = { CRON_SECRET: CRON } as Env;
    expect(await recusaRotinaAgendada(req({ authorization: `Bearer ${CRON}` }), env, db)).toBeNull();
    expect((await recusaRotinaAgendada(req({ authorization: "Bearer outro-segredo-qualquer-0123456789abcdef" }), env, db))?.status).toBe(401);
    expect((await recusaRotinaAgendada(req({ authorization: `Bearer ${CRON}x`, ...UA }), env, db))?.status).toBe(401);
  });

  it("mantém os chamadores legítimos que não usam o CRON_SECRET: segredo interno (Coolify) e cofre (pg_cron)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { db, chamadas } = cofre();
    const interno = { NOTIFICACOES_CRON_SECRET: "segredo-interno-notificacoes" } as Env;
    expect(await recusaRotinaAgendada(req({ "x-notificacoes-cron-secret": "segredo-interno-notificacoes" }), interno, db)).toBeNull();
    expect((await recusaRotinaAgendada(req({ "x-notificacoes-cron-secret": "errado" }), interno, db))?.status).toBe(503);

    // pg_cron/pg_net manda "Authorization: Bearer <cofre>" (migrations 091/093/120...): o banco confirma.
    expect(await recusaRotinaAgendada(req({ authorization: `Bearer ${COFRE}` }), {} as Env, db)).toBeNull();
    expect(await recusaRotinaAgendada(req({ authorization: `Bearer ${COFRE}` }), { CRON_SECRET: CRON } as Env, db)).toBeNull();
    expect(chamadas).toEqual([COFRE, COFRE]);
  });
});

describe("rotas agendadas recusam o User-Agent", () => {
  it("/api/cron/mensagem-do-dia", async () => {
    const r = await fraseDoDiaApi(req(UA, "/api/cron/mensagem-do-dia"), { CRON_SECRET: CRON } as Env);
    expect(r?.status).toBe(401);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await fraseDoDiaApi(req(UA, "/api/cron/mensagem-do-dia"), {} as Env))?.status).toBe(503);
  });

  it("/api/cron/notificacoes-financeiras e /api/internal/notificacoes/despachar", async () => {
    for (const caminho of ["/api/cron/notificacoes-financeiras", "/api/internal/notificacoes/despachar"]) {
      expect((await adminNotificacoes(req(UA, caminho), { CRON_SECRET: CRON } as Env))?.status).toBe(401);
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect((await adminNotificacoes(req(UA, caminho), {} as Env))?.status).toBe(503);
    }
  });

  it("nenhum módulo do Worker volta a aceitar o User-Agent como credencial", () => {
    const pasta = new URL("./", import.meta.url);
    const fontes = readdirSync(pasta).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.endsWith(".testutil.ts"));
    for (const f of fontes) expect(readFileSync(new URL(f, pasta), "utf8"), f).not.toMatch(/vercel-cron/i);
    const integracoes = readFileSync(new URL("./integrations-core.ts", import.meta.url), "utf8");
    expect(integracoes.match(/await recusaRotinaAgendada\(request, env\)/g)).toHaveLength(3);
  });
});
