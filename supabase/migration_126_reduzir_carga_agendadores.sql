-- migration_126 — reduzir a carga dos agendadores (pg_cron) no Supabase.
--
-- Contexto (07/10/2026): a organização no plano Free estourou a cota e o Supabase passou a
-- responder 402 em todas as chamadas. Os agendadores somavam ~2.700 execuções por dia, cada
-- uma gravando 5 linhas em cron.job_run_details (26 mil linhas desde 21/09, sem limpeza), e
-- disparavam a App com frequência muito maior do que o processo da Sra. Luck precisa.
--
-- Mudanças:
--   agenda-v46-liberacoes        * * * * *            -> */15 * * * *   (regra: liberação em até 5 dias úteis)
--   integracoes-sync-15min       */15 * * * *         -> 7 * * * *      (de hora em hora; o webhook do RD segue em tempo real)
--   integracoes-crm-continuacao  8 vezes por hora     -> 4 vezes por hora (5,20,35,50)
--   integracoes-rd-webhook-fila  * * * * *            -> */2 * * * *    (já não chama a App quando a fila está vazia)
--   novo: cron-limpar-historico  diário 03:30 UTC     apaga cron.job_run_details > 3 dias e net._http_response > 1 dia
--
-- Os nomes dos jobs continuam os mesmos (rollback e painéis seguem funcionando).
-- Não destrutiva para dados de negócio: só remove histórico técnico do pg_cron/pg_net.
-- Rollback: supabase/rollback/migration_126_rollback.sql.

select cron.alter_job(jobid, schedule := '*/15 * * * *') from cron.job where jobname = 'agenda-v46-liberacoes';
select cron.alter_job(jobid, schedule := '7 * * * *') from cron.job where jobname = 'integracoes-sync-15min';
select cron.alter_job(jobid, schedule := '5,20,35,50 * * * *') from cron.job where jobname = 'integracoes-crm-continuacao';
select cron.alter_job(jobid, schedule := '*/2 * * * *') from cron.job where jobname = 'integracoes-rd-webhook-fila';

create or replace function public.cron_limpar_historico()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from cron.job_run_details where end_time < now() - interval '3 days';
  delete from net._http_response where created < now() - interval '1 day';
end;
$$;

revoke all on function public.cron_limpar_historico() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'cron-limpar-historico';
select cron.schedule('cron-limpar-historico', '30 3 * * *', 'select public.cron_limpar_historico();');

-- Limpeza imediata do acumulado.
select public.cron_limpar_historico();
