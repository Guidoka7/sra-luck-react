-- RD Station / CRM scheduler drift verification — read-only.
-- Never invoke dispatch, cron or external APIs. Never return secrets / PII.
-- Run in sra-luck-production (xkoewdrblitvzxqpnvfk) and post-change clone.
with defs as (
 select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure) as def
), cfg as (
 select
 (select config->>'ativo' from public.integracoes_config
  where provedor='rd_station' and funcao='importacao') as enabled,
 (select ativo from public.integracoes_estado
  where provedor='rd_station') as provider_active,
 (select dados->>'concluidaEm' from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_importacao_progresso') as import_complete
), policy as (
 select path, daily_limit, min_interval_seconds,manual_pause,
   paused_until,last_dispatch_at,last_success_at
 from sra_internal.scheduler_policy
 where path in ('/api/cron/integracoes','/api/cron/integracoes/crm')
)
select
 (select pg_catalog.md5(def) from defs) as current_function_definition_md5,
 (select pg_catalog.md5(def)='43edcbc71833bc1b7c473d43202d6fbd' from defs) as matches_audited_baseline,
 (select def like '%scheduler_dispatch(''/api/cron/integracoes'')%' from defs) as uses_generic_endpoint,
 (select def like '%scheduler_dispatch(''/api/cron/integracoes/crm'')%' from defs) as uses_dedicated_crm_endpoint,
 (select def like '%perform public.integracoes_disparar_fila_rd();%' from defs) as queue_guard_present,
 (select def like '%sra_internal.scheduler_check();%' from defs) as scheduler_check_present,
 (select def like '%v_progresso->>''concluidaEm'' is not null%' from defs) as legacy_sales_only_guard,
 (select def like '%public.integracoes_crm_ha_trabalho()%' from defs) as comprehensive_work_guard,
 public.integracoes_crm_ha_trabalho() as current_work_pending,
 (select dados->>'concluidaEm' is null
  from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_importacao_progresso') as sales_import_pending,
 (select dados->>'concluidaEm' from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_contagens') as mirror_last_completed_at,
 (select not has_function_privilege('anon','public.integracoes_disparar_continuacao_crm()','EXECUTE')) as anon_cannot_call_function,
 (select not has_function_privilege('authenticated','public.integracoes_disparar_continuacao_crm()','EXECUTE')) as authenticated_cannot_call_function,
 (select exists(
    select 1 from sra_internal.scheduler_policy
    where path='/api/cron/integracoes/crm'
      and manual_pause is true
      and daily_limit between 1 and 24
      and min_interval_seconds >= 3600
  )) as rollout_ready,
 (select enabled from cfg) as import_enabled,
 (select provider_active from cfg) as provider_active,
 (select import_complete is null from cfg) as import_in_progress,
 (select coalesce(jsonb_agg(jsonb_build_object('path',path,'daily_limit',daily_limit,
    'min_interval_seconds',min_interval_seconds,'manual_pause',manual_pause,
    'paused_until',paused_until,'last_dispatch_at',last_dispatch_at,
    'last_success_at',last_success_at)
  order by path),'[]'::jsonb) from policy) as scheduler_limits,
 (select count(*) from sra_internal.scheduler_requests
  where path='/api/cron/integracoes/crm') as crm_dispatches_recorded,
 (select count(*) from sra_internal.scheduler_requests
  where path='/api/cron/integracoes') as generic_dispatches_recorded;
