import { describe,it,expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root=path.resolve(process.cwd());
const read=(p:string)=>fs.readFileSync(path.join(root,p),"utf8");
describe("Marketing senha compartilhada",()=>{
 it("cobre Previsão Anual, Mapeamento e toda a família de APIs da aba",()=>{
  const index=read("worker/index.ts"),app=read("src/main.tsx");
  expect(index).toMatch(/requireMarketingPassword\(request,\s*env\)/);
  expect(index).toMatch(/marketingPasswordApi\(request,\s*env\)/);
  expect(app).toMatch(/path\.startsWith\(\"\/admin\/marketing\/\"\)/);
  expect(app).toContain("<MarketingPasswordGate>{conteudo}</MarketingPasswordGate>");
  expect(app).toContain('path === "/admin/marketing/mapeamento-vendas"');
  expect(app).toContain('path === "/admin/marketing/previsao-anual"');
  expect(read("worker/marketing-password.ts")).toContain('startsWith("/api/admin/marketing/")');
 });
 it("senha nunca é guardada nem liberada pelo navegador",()=>{
  const backend=read("worker/marketing-password.ts");
  const frontend=read("src/features/marketing/MarketingPasswordGate.tsx");
  expect(backend).toContain('"PBKDF2"');
  expect(backend).toContain("240000");
  expect(backend).toContain("marketing_access_failures");
  expect(backend).toContain("HttpOnly; SameSite=Lax");
  expect(backend).toContain("v.revision===revision");
  expect(backend).toContain("v.actor===actor");
  expect(frontend).toContain("autoComplete");
  expect(frontend).not.toContain("localStorage");
  expect(frontend).not.toContain("sessionStorage");
 });
 it("configuração de senha é exclusiva do acesso técnico",()=>{
  const backend=read("worker/marketing-password.ts");
  const exclusive=read("worker/admin-rotas-dev.ts");
  const perms=read("worker/admin-route-permissions.ts");
  expect(backend).toContain("actor.startsWith(DEV_CONSOLE_ADMIN_PREFIX)");
  expect(backend).toContain('action==="config" && !technical');
  expect(exclusive).toContain('pathname === "/api/admin/marketing-acesso/config"');
  expect(perms).toContain('path === "/api/admin/marketing-acesso/unlock"');
 });
 it("migração isolada só permite leitura/escrita ao service role",()=>{
  const sql=read("supabase/migration_143_marketing_access_password.sql");
  expect(sql).toContain("enable row level security");
  expect(sql).toContain("revoke all");
  expect(sql).toContain("marketing_access_failures");
 });
});
