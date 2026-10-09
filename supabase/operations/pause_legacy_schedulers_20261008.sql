-- Executar SOMENTE em sbohknqapprimtspczio após confirmar a migração da aplicação.
create schema if not exists sra_internal;
revoke all on schema sra_internal from public,anon,authenticated;
create table if not exists sra_internal.operational_checkpoints(task_key text primary key,created_at timestamptz not null default now(),snapshot jsonb not null);
alter table sra_internal.operational_checkpoints enable row level security;
revoke all on sra_internal.operational_checkpoints from public,anon,authenticated;
insert into sra_internal.operational_checkpoints(task_key,snapshot)
select 'crm_safety_20261008_old_scheduler_paused',jsonb_build_object('jobs',(select jsonb_agg(to_jsonb(j)) from cron.job j),'reason','Aplicação e Console ativos usam xkoewdrblitvzxqpnvfk; banco antigo preservado sem processamento automático duplicado.')
on conflict(task_key) do nothing;
select cron.alter_job(jobid,active:=false) from cron.job where active;

