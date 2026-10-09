import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const proposedPatch = readFileSync(
  new URL("../qa/rd/proposta_correcao_dispatch_crm_NAO_APLICAR.sql", import.meta.url), "utf8"
);
const appRoutes = readFileSync(new URL("./integrations-core.ts", import.meta.url), "utf8");
const rollback = readFileSync(
  new URL("../qa/rd/rollback_dispatch_crm_NAO_APLICAR.sql", import.meta.url), "utf8"
);
const preparation = readFileSync(
  new URL("../qa/rd/preparar_policy_crm_NAO_APLICAR.sql", import.meta.url), "utf8"
);

function newFunctionBody(sql: string): string {
  const start = sql.indexOf("create or replace function public.integracoes_disparar_continuacao_crm()");
  const end = sql.indexOf("$function$;", start);
  if (start < 0 || end < 0) throw new Error("Definição da função ausente");
  return sql.slice(start, end);
}

describe("proposta isolada de continuação do CRM", () => {
  it("envia para o endpoint dedicado, não para o agendador genérico", () => {
    const body = newFunctionBody(proposedPatch);
    expect(body).toContain("sra_internal.scheduler_dispatch('/api/cron/integracoes/crm')");
    expect(body).not.toContain("sra_internal.scheduler_dispatch('/api/cron/integracoes')");
  });

  it("o backend mantém POST autenticado para a rota dedicada", () => {
    expect(appRoutes).toContain('path === "/api/cron/integracoes/crm" && request.method === "POST"');
    expect(appRoutes).toContain("async function cronContinuacaoCrm(");
    expect(appRoutes).toContain("await rotinaAgendadaAutorizada(request, env)");
  });

  it("preserva ativação do RD, fila e inclui condição de progresso do espelho", () => {
    const body = newFunctionBody(proposedPatch);
    for (const required of [
      "public.integracoes_disparar_fila_rd()",
      "public.integracoes_estado",
      "public.integracoes_config",
      "public.integracoes_crm_ha_trabalho()",
      "if not public.integracoes_crm_ha_trabalho() then",
      "security definer",
      "set search_path = ''",
    ]) expect(body.toLowerCase()).toContain(required.toLowerCase());
  });

  it("inclui pré-condições contra schema drift e mantém SECURITY DEFINER fechado", () => {
    expect(proposedPatch).toContain("DRIFT:");
    expect(proposedPatch).toContain("DRIFT_DDL:");
    expect(proposedPatch).toContain("CRM_ROLLOUT_NOT_READY:");
    expect(proposedPatch).toContain("CRM_ROLLOUT_POLICY_CHANGED:");
    expect(proposedPatch).toContain("manual_pause is true");
    expect(proposedPatch).toContain("min_interval_seconds >= 3600");
    expect(proposedPatch).toContain("daily_limit between 1 and 24");
    expect(proposedPatch).not.toMatch(/update\\s+sra_internal\\.scheduler_policy|insert\\s+into\\s+sra_internal\\.scheduler_policy/i);
    expect(proposedPatch).toContain("pg_catalog.md5(old_def) <> '43edcbc71833bc1b7c473d43202d6fbd'");
    expect(proposedPatch).toContain("crm_importacao_progresso");
    expect(proposedPatch).toContain("v_progresso->>''concluidaEm'' is not null");
    expect(proposedPatch).toContain("raise exception 'PATCH_NAO_CONFIRMADO");
    expect(proposedPatch).toContain("revoke all on function public.integracoes_disparar_continuacao_crm()");
    expect(proposedPatch).toContain("from public, anon, authenticated");
    expect(proposedPatch).toContain("not has_function_privilege('service_role'");
    expect(proposedPatch).not.toMatch(/(?:cron\.alter_job|cron\.schedule|cron\.unschedule|update\s+public\.integracoes_config)/i);
  });
  it("rollback retorna à função anterior somente sob pré-condições seguras", () => {
    const body = newFunctionBody(rollback);
    expect(rollback).toContain("DRIFT_ROLLBACK:");
    expect(body).toContain("v_progresso->>'concluidaEm' is not null");
    expect(body).toContain("sra_internal.scheduler_dispatch('/api/cron/integracoes')");
    expect(body).not.toContain("sra_internal.scheduler_dispatch('/api/cron/integracoes/crm')");
    expect(rollback).toContain("revoke all on function public.integracoes_disparar_continuacao_crm()");
    expect(rollback).toContain("not has_function_privilege('service_role'");
    expect(rollback).not.toMatch(/(?:cron\.alter_job|cron\.schedule|cron\.unschedule|delete\s+from\s+public\.)/i);
  });
  it("sem intervalo extra, 24 disparos a cada 15 minutos podem terminar em 6 horas", () => {
    const cronMinutes = 15;
    const maximumPerDay = 24;
    const lastDispatchMinutes = (maximumPerDay - 1) * cronMinutes;
    expect(lastDispatchMinutes).toBe(345);
    expect((lastDispatchMinutes + cronMinutes) / 60).toBe(6);
    const hourlyMinimumSeconds = 3600;
    expect(hourlyMinimumSeconds / 60).toBe(60);
  });

  it("plano de corte pausa a rota antes de atualizar o despachante e não faz chamadas HTTP", () => {
    expect(preparation).toContain("manual_pause=true");
    expect(preparation).toContain("min_interval_seconds=3600");
    expect(preparation).toContain("daily_limit=24");
    expect(preparation).toContain("43edcbc71833bc1b7c473d43202d6fbd");
    expect(preparation).not.toMatch(/(?:net\.http_post|cron\.schedule|cron\.unschedule|scheduler_dispatch\()/i);
  });
  it("rollback requer pausa da rota dedicada e não a libera automaticamente", () => {
    expect(rollback).toContain("PAUSAR_CRM_ANTES_ROLLBACK:");
    expect(rollback).toContain("manual_pause is true");
    expect(rollback).not.toMatch(/set\s+manual_pause\s*=\s*false/i);
  });

});
