-- Rollback da migration_126: volta os horários anteriores e remove a limpeza diária.
-- O histórico já apagado de cron.job_run_details/net._http_response não volta (era só log técnico).
select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'agenda-v46-liberacoes';
select cron.alter_job(jobid, schedule := '*/15 * * * *') from cron.job where jobname = 'integracoes-sync-15min';
select cron.alter_job(jobid, schedule := '5,10,20,25,35,40,50,55 * * * *') from cron.job where jobname = 'integracoes-crm-continuacao';
select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'integracoes-rd-webhook-fila';
select cron.unschedule(jobid) from cron.job where jobname = 'cron-limpar-historico';
drop function if exists public.cron_limpar_historico();
