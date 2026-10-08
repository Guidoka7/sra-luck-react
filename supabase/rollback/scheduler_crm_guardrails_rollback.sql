-- Restaura os disparadores conhecidos antes da proteção, preservando dados e histórico.
-- A configuração da migration_126 permanece: este rollback não reativa cron no banco antigo.
do $rollback$
declare f jsonb;
begin
  for f in select jsonb_array_elements(snapshot->'functions')
  from sra_internal.operational_checkpoints where task_key='crm_safety_20261008_before_126'
  loop
    if f->>'name' in ('integracoes_disparar_sync','integracoes_disparar_fila_rd') then
      execute f->>'definition';
    end if;
  end loop;
end;
$rollback$;
create or replace function public.integracao_fila_rd_ao_inserir()
returns trigger language plpgsql security definer set search_path=public as $$
begin perform public.integracoes_disparar_fila_rd(); return null; end;
$$;
drop trigger if exists trg_integracao_fila_rd_ao_inserir on public.integracao_fila;
create trigger trg_integracao_fila_rd_ao_inserir after insert on public.integracao_fila for each row
when(new.provedor='rd_station' and new.operacao='webhook_negociacao')
execute function public.integracao_fila_rd_ao_inserir();
create or replace function public.integracoes_disparar_continuacao_crm()
returns void language plpgsql security definer set search_path=public as $$
declare v_url text; v_segredo text;
begin
  if not public.integracoes_crm_ha_trabalho() then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name='sra_luck_app_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name='sra_luck_cron_secret';
  if v_url is null or v_segredo is null or v_url !~ '^https://' then return; end if;
  perform net.http_post(url:=rtrim(v_url,'/')||'/api/cron/integracoes/crm',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_segredo),body:='{}'::jsonb,timeout_milliseconds:=55000);
end;
$$;
create or replace function public.cron_limpar_historico()
returns void language plpgsql security definer set search_path=public as $$
begin
  delete from cron.job_run_details where end_time<now()-interval '3 days';
  delete from net._http_response where created<now()-interval '1 day';
end;
$$;
revoke all on function public.integracao_fila_rd_ao_inserir(),public.integracoes_disparar_continuacao_crm(),public.cron_limpar_historico() from public,anon,authenticated;
