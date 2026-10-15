import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type VercelRoute = { src?: string; dest?: string };
type VercelConfig = { crons?: { path: string; schedule: string }[]; routes?: VercelRoute[]; functions?: Record<string, unknown> };

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as VercelConfig;

describe("agendamento diário sem disparadores duplicados", () => {
  it("não agenda na Vercel as rotinas já agendadas no pg_cron", () => {
    const duplicatedPaths = new Set(["/api/cron/mensagem-do-dia", "/api/cron/notificacoes-financeiras"]);
    const crons = vercel.crons ?? [];
    expect(crons.filter(job => duplicatedPaths.has(job.path))).toEqual([]);
  });

  it("mantém a rota serverless para chamadas autorizadas e as demais APIs", () => {
    expect(vercel.functions).toHaveProperty("api/index.ts");
    expect(vercel.routes).toContainEqual(expect.objectContaining({
      src: "/api/(.*)",
      dest: "/api/index",
    }));
  });
});
