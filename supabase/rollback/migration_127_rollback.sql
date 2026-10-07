-- Rollback da migration_127: remove os gatilhos e a linha do tempo (o histórico de eventos é perdido).
drop trigger if exists trg_eventos_jornada_agenda_liberada on public.agendamentos;
drop function if exists public.eventos_jornada_agenda_liberada();
drop trigger if exists trg_eventos_jornada_parcela on public.boletos;
drop function if exists public.eventos_jornada_parcela();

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

drop table if exists public.eventos_jornada;
