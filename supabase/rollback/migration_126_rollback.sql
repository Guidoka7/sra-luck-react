-- Rollback da migration_126: volta os agendadores para a frequência anterior e remove os gatilhos.
-- O histórico técnico já apagado (cron.job_run_details/net._http_response) não volta.
drop trigger if exists trg_agenda_liberar_ao_alterar on public.agendamentos;
drop function if exists public.agenda_liberar_ao_alterar();
drop trigger if exists trg_integracao_fila_rd_ao_inserir on public.integracao_fila;
drop function if exists public.integracao_fila_rd_ao_inserir();

select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'agenda-v46-liberacoes';
select cron.alter_job(jobid, schedule := '*/15 * * * *') from cron.job where jobname = 'integracoes-sync-15min';
select cron.alter_job(jobid, schedule := '5,10,20,25,35,40,50,55 * * * *') from cron.job where jobname = 'integracoes-crm-continuacao';
select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'integracoes-rd-webhook-fila';

-- Disparador da continuação sem a checagem de trabalho (versão da migration_118).
create or replace function public.integracoes_disparar_continuacao_crm()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_segredo text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'sra_luck_app_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'sra_luck_cron_secret';
  if v_url is null or v_segredo is null or v_url !~ '^https://' then
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/integracoes/crm',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_segredo),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;
drop function if exists public.integracoes_crm_ha_trabalho();
-- crm_contagens_do_espelho() fica: o código desta versão a usa; sem uso não custa nada.

select cron.unschedule(jobid) from cron.job where jobname = 'cron-limpar-historico';
drop function if exists public.cron_limpar_historico();
