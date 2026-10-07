-- migration_126 — agendadores sob demanda: parar de consultar o banco e a App o tempo todo.
--
-- Contexto (07/10/2026): a organização no plano Free estourou a cota e o Supabase passou a responder
-- 402 em tudo. Os agendadores somavam ~2.700 disparos/dia (cada um gravando 5 linhas em
-- cron.job_run_details, 26 mil desde 21/09) e a varredura do RD relia 25 mil negociações e 36 mil
-- contatos a cada 6 h, mesmo com a importação desligada.
--
-- Agora:
--   agenda-v46-liberacoes        a cada 1 min  -> GATILHO na alteração do agendamento (pagamento,
--                                                comparecimento, status) + 1x/dia às 00:05 de Brasília,
--                                                porque o prazo de 5 dias úteis vence pela data, sem
--                                                nenhuma alteração no registro.
--   integracoes-rd-webhook-fila  a cada 1 min  -> GATILHO quando um webhook entra na fila + 1x/dia
--                                                (retentativas que ficaram para depois).
--   integracoes-sync-15min       a cada 15 min -> 1x/dia (03:07 de Brasília).
--   integracoes-crm-continuacao  8x por hora   -> a cada 15 min, mas SÓ chama a App quando há trabalho
--                                                de verdade (importação ligada E varredura em andamento
--                                                ou vencida há 23 h). Importação desligada = nada.
--   novo: cron-limpar-historico  diário        -> cron.job_run_details > 3 dias, net._http_response > 1 dia.
--   novo: crm_contagens_do_espelho()           -> contagem por funil calculada no banco (a varredura
--                                                incremental não relê o RD inteiro para contar).
--
-- Os nomes dos jobs são mantidos. Não destrutiva para dados de negócio.
-- Rollback: supabase/rollback/migration_126_rollback.sql.

-- ------------------------------------------------------------------ agenda: liberação por gatilho

create or replace function public.agenda_liberar_ao_alterar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.agenda_cirurgica_liberada_em is null
     and new.status in ('confirmado', 'realizado')
     and new.comparecimento_status = 'compareceu'
     and new.quitacao_status = 'paga' then
    -- Idempotente; só libera se o prazo de 5 dias úteis já venceu. A atualização interna mexe apenas
    -- em agenda_cirurgica_liberada_em/updated_at, que não disparam este gatilho de novo.
    perform public.agenda_tentar_liberar_cirurgia(new.id, 'sistema:gatilho-v46');
  end if;
  return null;
end;
$$;

revoke all on function public.agenda_liberar_ao_alterar() from public, anon, authenticated;

drop trigger if exists trg_agenda_liberar_ao_alterar on public.agendamentos;
create trigger trg_agenda_liberar_ao_alterar
after insert or update of status, comparecimento_status, quitacao_status, comparecimento_em, quitacao_em, agenda_cirurgica_prazo_ajuste_dias
on public.agendamentos
for each row execute function public.agenda_liberar_ao_alterar();

-- 00:05 de Brasília: o dia vira e os prazos que venceram hoje são liberados.
select cron.alter_job(jobid, schedule := '5 3 * * *') from cron.job where jobname = 'agenda-v46-liberacoes';

-- ------------------------------------------------------------------ fila do webhook RD: por gatilho

create or replace function public.integracao_fila_rd_ao_inserir()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- pg_net só envia depois do commit: a App encontra o evento gravado.
  perform public.integracoes_disparar_fila_rd();
  return null;
end;
$$;

revoke all on function public.integracao_fila_rd_ao_inserir() from public, anon, authenticated;

drop trigger if exists trg_integracao_fila_rd_ao_inserir on public.integracao_fila;
create trigger trg_integracao_fila_rd_ao_inserir
after insert on public.integracao_fila
for each row
when (new.provedor = 'rd_station' and new.operacao = 'webhook_negociacao')
execute function public.integracao_fila_rd_ao_inserir();

-- Retentativas adiadas (backoff) são varridas uma vez por dia; também andam a cada webhook novo.
select cron.alter_job(jobid, schedule := '20 6 * * *') from cron.job where jobname = 'integracoes-rd-webhook-fila';

-- ------------------------------------------------------------------ CRM: 1x/dia e só com trabalho

select cron.alter_job(jobid, schedule := '7 6 * * *') from cron.job where jobname = 'integracoes-sync-15min';

create or replace function public.integracoes_crm_ha_trabalho()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ativo boolean;
  v_prog jsonb;
  v_cont jsonb;
  v_orig jsonb;
begin
  select coalesce((config->>'ativo')::boolean, false) into v_ativo
    from public.integracoes_config where provedor = 'rd_station' and funcao = 'importacao';
  if not coalesce(v_ativo, false) then
    return false; -- importação desligada: nenhuma leitura do RD, nenhuma chamada à App.
  end if;
  if not coalesce((select ativo from public.integracoes_estado where provedor = 'rd_station'), false) then
    return false;
  end if;

  select dados into v_prog from public.integracao_catalogos where provedor = 'rd_station' and chave = 'crm_importacao_progresso';
  if v_prog is not null and v_prog->>'concluidaEm' is null then return true; end if;

  select dados into v_cont from public.integracao_catalogos where provedor = 'rd_station' and chave = 'crm_contagens';
  if v_cont is null or v_cont->>'concluidaEm' is null then return true; end if;
  if (v_cont->>'concluidaEm')::timestamptz < now() - interval '23 hours' then return true; end if;
  if not exists (select 1 from public.crm_rd_negociacoes) then return true; end if;

  select dados into v_orig from public.integracao_catalogos where provedor = 'rd_station' and chave = 'crm_origem_resolucao';
  if v_cont->'espelho'->>'concluidoEm' is not null
     and (v_orig is null or v_orig->>'espelhoDe' is distinct from v_cont->'espelho'->>'concluidoEm') then
    return true;
  end if;
  if jsonb_array_length(coalesce(v_orig->'vendasPendentes', '[]'::jsonb)) > 0 then return true; end if;

  return false;
end;
$$;

revoke all on function public.integracoes_crm_ha_trabalho() from public, anon, authenticated;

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
  if not public.integracoes_crm_ha_trabalho() then
    return;
  end if;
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

revoke all on function public.integracoes_disparar_continuacao_crm() from public, anon, authenticated;

select cron.alter_job(jobid, schedule := '*/15 * * * *') from cron.job where jobname = 'integracoes-crm-continuacao';

-- Contagem por funil a partir do espelho (mesmo formato de ContagemFunil em worker/crm-contagens.ts).
create or replace function public.crm_contagens_do_espelho()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select pipeline_id,
           coalesce(nullif(status, ''), 'sem_status') as st,
           coalesce(nullif(stage_id, ''), 'sem_etapa') as et,
           coalesce(nullif(owner_id, ''), 'sem_responsavel') as rs,
           coalesce(to_char(criada_em at time zone 'America/Sao_Paulo', 'YYYY-MM'), 'sem_data') as ms
      from public.crm_rd_negociacoes
     where pipeline_id is not null
  ),
  agg as (
    select pipeline_id, 'status' as dim, st as k, count(*) as n from base group by pipeline_id, st
    union all select pipeline_id, 'etapas', et, count(*) from base group by pipeline_id, et
    union all select pipeline_id, 'responsaveis', rs, count(*) from base group by pipeline_id, rs
    union all select pipeline_id, 'meses', ms, count(*) from base group by pipeline_id, ms
  ),
  por_dim as (
    select pipeline_id, dim, jsonb_object_agg(k, n) as obj from agg group by pipeline_id, dim
  ),
  totais as (
    select pipeline_id, count(*) as total from base group by pipeline_id
  ),
  por_funil as (
    select d.pipeline_id, jsonb_build_object('total', t.total) || jsonb_object_agg(d.dim, d.obj) as c
      from por_dim d join totais t using (pipeline_id)
     group by d.pipeline_id, t.total
  )
  select coalesce(jsonb_object_agg(pipeline_id, c), '{}'::jsonb) from por_funil;
$$;

revoke all on function public.crm_contagens_do_espelho() from public, anon, authenticated;
grant execute on function public.crm_contagens_do_espelho() to service_role;

-- ------------------------------------------------------------------ limpeza do histórico técnico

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

select public.cron_limpar_historico();
