import { afterEach, expect, it, vi } from "vitest";
import { createServiceSupabaseClient } from "./supabase";

afterEach(() => vi.unstubAllGlobals());

it("consultas operacionais usam o ciclo ativo e consultas históricas preservam a relação explícita", async () => {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  const db = createServiceSupabaseClient({ SUPABASE_URL: "https://qa.local", SUPABASE_SERVICE_ROLE_KEY: "qa" });
  await db.from("boletos").select("id");
  await db.from("boletos_historico").select("id");
  await db.from("boletos_todos").select("id");
  expect(urls.map(url => new URL(url).pathname)).toEqual([
    "/rest/v1/boletos_ativas", "/rest/v1/boletos_historico", "/rest/v1/boletos_todos",
  ]);
});
