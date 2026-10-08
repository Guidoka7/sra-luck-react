-- Executar no projeto correto ANTES da migration_126; contém apenas configuração e metadados.
-- É um checkpoint operacional, não um backup completo dos dados de negócio.
create schema if not exists sra_internal;
revoke all on schema sra_internal from public, anon, authenticated;
create table if not exists sra_internal.operational_checkpoints (
  task_key text primary key,
  created_at timestamptz not null default now(),
  snapshot jsonb not null
);
alter table sra_internal.operational_checkpoints enable row level security;
revoke all on sra_internal.operational_checkpoints from public, anon, authenticated;
insert into sra_internal.operational_checkpoints(task_key,snapshot)
select 'crm_safety_20261008_before_126',jsonb_build_object(
'jobs',(select jsonb_agg(to_jsonb(j)) from cron.job j),
'functions',(select jsonb_agg(jsonb_build_object('name',p.proname,'definition',pg_get_functiondef(p.oid))) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('integracoes_disparar_sync','integracoes_disparar_continuacao_crm','integracoes_disparar_fila_rd','integracoes_cron_autorizado')),
'rd_config',(select jsonb_agg(to_jsonb(c)) from public.integracoes_config c where provedor='rd_station'),
'rd_estado',(select jsonb_agg(to_jsonb(e)) from public.integracoes_estado e),
'vault_names',(select jsonb_agg(name) from vault.secrets),
'counts',jsonb_build_object('clientes',(select count(*) from public.clientes),'novas_vendas',(select count(*) from public.novas_vendas),'backup_vendas',(select count(*) from public.novas_vendas_backup_outros_funis_20260929)),
'logs_older_3d',(select count(*) from cron.job_run_details where end_time<now()-interval '3 days')
) on conflict(task_key) do nothing;

