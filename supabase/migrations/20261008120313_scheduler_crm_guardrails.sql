-- Guardrails de produção após migration_126. Sem segredos nem payloads pessoais no monitor.
create schema if not exists sra_internal;
revoke all on schema sra_internal from public, anon, authenticated;

create table if not exists sra_internal.operational_checkpoints (
  task_key text primary key,
  created_at timestamptz not null default now(),
  snapshot jsonb not null
);
alter table sra_internal.operational_checkpoints enable row level security;
revoke all on sra_internal.operational_checkpoints from public, anon, authenticated;

create table if not exists sra_internal.scheduler_policy (
  path text primary key,
  daily_limit integer not null check (daily_limit between 1 and 200),
  min_interval_seconds integer not null check (min_interval_seconds >= 10),
  last_dispatch_at timestamptz,
  paused_until timestamptz,
  manual_pause boolean not null default false,
  pause_reason text,
  consecutive_failures integer not null default 0,
  last_failure_at timestamptz,
  last_success_at timestamptz
);
create table if not exists sra_internal.scheduler_samples (
  hour timestamptz primary key,
  database_bytes bigint not null check(database_bytes>0)
);
create table if not exists sra_internal.scheduler_requests (
  request_id bigint primary key,
  path text not null references sra_internal.scheduler_policy(path),
  dispatched_at timestamptz not null default now(),
  checked_at timestamptz,
  status_code integer,
  error_code text
);
create index if not exists scheduler_requests_path_time on sra_internal.scheduler_requests(path, dispatched_at desc);
create index if not exists scheduler_requests_pending on sra_internal.scheduler_requests(dispatched_at) where checked_at is null;
create table if not exists sra_internal.scheduler_alerts (
  id bigint generated always as identity primary key,
  path text not null,
  code text not null,
  created_at timestamptz not null default now(),
  occurrences integer not null default 1,
  last_seen_at timestamptz not null default now()
);
create index if not exists scheduler_alerts_path_time on sra_internal.scheduler_alerts(path, last_seen_at desc);
alter table sra_internal.scheduler_policy enable row level security;
alter table sra_internal.scheduler_requests enable row level security;
alter table sra_internal.scheduler_alerts enable row level security;
alter table sra_internal.scheduler_samples enable row level security;
revoke all on all tables in schema sra_internal from public, anon, authenticated;
revoke all on all sequences in schema sra_internal from public, anon, authenticated;

insert into sra_internal.scheduler_policy(path,daily_limit,min_interval_seconds) values
('/api/cron/integracoes',2,300),
('/api/cron/integracoes/crm',24,120),
('/api/cron/integracoes/rd-webhooks',48,60)
on conflict(path) do nothing;

create or replace function sra_internal.scheduler_alert(p_path text,p_code text)
returns void language plpgsql security definer set search_path='' as $$
begin
  update sra_internal.scheduler_alerts set occurrences=occurrences+1,last_seen_at=now()
  where id=(select id from sra_internal.scheduler_alerts where path=p_path and code=p_code
  and created_at>=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
  order by id desc limit 1);
  if not found then
    insert into sra_internal.scheduler_alerts(path,code) values(p_path,p_code);
    insert into public.integracao_eventos(provedor,event_type,referencia,payload,status,erro,processado_em)
    values('rd_station','scheduler_alerta',p_path,jsonb_build_object('codigo',p_code,'caminho',p_path,'escritaNoRd',false),'erro',p_code,now());
  end if;
end;
$$;

create or replace function sra_internal.scheduler_check()
returns void language plpgsql security definer set search_path='' as $$
declare
  r record;
  v_error text;
  v_body jsonb;
  v_failures integer;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('sra_scheduler_check')) then return; end if;
  for r in
    select q.*,h.status_code as http_status,h.timed_out,h.error_msg,h.content
    from sra_internal.scheduler_requests q left join net._http_response h on h.id=q.request_id
    where q.checked_at is null and (h.id is not null or q.dispatched_at<now()-interval '2 minutes')
    order by q.dispatched_at,q.request_id
  loop
    v_body:=null;
    v_error:=null;
    if r.content is not null then
      begin v_body:=r.content::jsonb; exception when invalid_text_representation then v_body:=null; end;
    end if;
    if r.http_status is null then v_error:='HTTP_SEM_RESPOSTA';
    elsif coalesce(r.timed_out,false) then v_error:='HTTP_TIMEOUT';
    elsif r.http_status<200 or r.http_status>=300 then v_error:='HTTP_'||r.http_status;
    elsif (v_body->>'erro' is not null or v_body->'crm'->>'erro' is not null or v_body->'fila'->>'erro' is not null) then v_error:='APLICACAO_ERRO';
    end if;
    update sra_internal.scheduler_requests set checked_at=now(),status_code=r.http_status,error_code=v_error where request_id=r.request_id;
    if v_error is null then
      update sra_internal.scheduler_policy set consecutive_failures=0,last_success_at=now() where path=r.path;
    else
      update sra_internal.scheduler_policy set consecutive_failures=consecutive_failures+1,last_failure_at=now() where path=r.path
      returning consecutive_failures into v_failures;
      perform sra_internal.scheduler_alert(r.path,v_error);
      if r.http_status in (401,403) then
        update sra_internal.scheduler_policy set manual_pause=true,pause_reason=v_error where path=r.path;
      elsif v_failures>=3 then
        update sra_internal.scheduler_policy set paused_until=now()+interval '1 hour',pause_reason=v_error where path=r.path;
      end if;
    end if;
  end loop;
end;
$$;

create or replace function sra_internal.scheduler_allowed(p_path text)
returns boolean language plpgsql security definer set search_path='' as $$
declare p sra_internal.scheduler_policy%rowtype; v_count integer; v_bytes bigint; v_previous bigint;
begin
  select * into p from sra_internal.scheduler_policy where path=p_path for update;
  if not found then return false; end if;
  if p.manual_pause or p.paused_until>now() then return false; end if;
  v_bytes:=pg_catalog.pg_database_size(current_database());
  select database_bytes into v_previous from sra_internal.scheduler_samples where hour>=now()-interval '24 hours' order by hour limit 1;
  insert into sra_internal.scheduler_samples(hour,database_bytes) values(date_trunc('hour',now()),v_bytes) on conflict(hour) do nothing;
  if v_bytes>350*1024::bigint*1024 or (v_previous is not null and v_bytes-v_previous>64*1024::bigint*1024) then
    update sra_internal.scheduler_policy set manual_pause=true,pause_reason='BANCO_LIMITE_PREVENTIVO' where path=p_path;
    perform sra_internal.scheduler_alert(p_path,'BANCO_LIMITE_PREVENTIVO'); return false;
  end if;
  if p.last_dispatch_at>now()-pg_catalog.make_interval(secs=>p.min_interval_seconds) then return false; end if;
  select count(*) into v_count from sra_internal.scheduler_requests where path=p_path
  and dispatched_at>=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if v_count>=p.daily_limit then perform sra_internal.scheduler_alert(p_path,'LIMITE_DIARIO'); return false; end if;
  return true;
end;
$$;

create or replace function sra_internal.scheduler_dispatch(p_path text)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_url text; v_secret text; v_request bigint;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('sra_scheduler:'||p_path)) then return null; end if;
  perform sra_internal.scheduler_check();
  if not sra_internal.scheduler_allowed(p_path) then return null; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name='sra_luck_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='sra_luck_cron_secret';
  if v_url is null or v_secret is null or length(v_secret)<32 or v_url !~ '^https://[a-zA-Z0-9.-]+$' then
    perform sra_internal.scheduler_alert(p_path,'CONFIGURACAO_AGENDADOR_AUSENTE'); return null;
  end if;
  v_request:=net.http_post(url:=v_url||p_path,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_secret),body:='{}'::jsonb,timeout_milliseconds:=15000);
  insert into sra_internal.scheduler_requests(request_id,path) values(v_request,p_path);
  update sra_internal.scheduler_policy set last_dispatch_at=now() where path=p_path;
  return v_request;
end;
$$;

create or replace function public.integracoes_disparar_fila_rd()
returns void language plpgsql security definer set search_path='' as $$
begin
  if not coalesce((select ativo from public.integracoes_estado where provedor='rd_station'),false) then return; end if;
  if not exists(select 1 from public.integracao_fila where provedor='rd_station' and operacao='webhook_negociacao'
  and estado in ('pendente','processando') and tentativas<max_tentativas and proxima_tentativa_em<=now()) then return; end if;
  perform sra_internal.scheduler_dispatch('/api/cron/integracoes/rd-webhooks');
end;
$$;

create or replace function public.integracao_fila_rd_ao_inserir()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from inserted_rows where provedor='rd_station' and operacao='webhook_negociacao') then
    perform public.integracoes_disparar_fila_rd();
  end if;
  return null;
end;
$$;
drop trigger if exists trg_integracao_fila_rd_ao_inserir on public.integracao_fila;
create trigger trg_integracao_fila_rd_ao_inserir after insert on public.integracao_fila
referencing new table as inserted_rows for each statement execute function public.integracao_fila_rd_ao_inserir();

create or replace function public.integracoes_disparar_sync()
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sra_internal.scheduler_check();
  if exists(select 1 from public.integracoes_estado where ativo and provedor in ('rd_station','conta_azul')) then
    perform sra_internal.scheduler_dispatch('/api/cron/integracoes');
  end if;
end;
$$;

create or replace function public.integracoes_disparar_continuacao_crm()
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sra_internal.scheduler_check();
  perform public.integracoes_disparar_fila_rd();
  if public.integracoes_crm_ha_trabalho() then
    perform sra_internal.scheduler_dispatch('/api/cron/integracoes/crm');
  end if;
end;
$$;

create or replace function public.integracoes_monitoramento()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform sra_internal.scheduler_check();
  return jsonb_build_object(
    'atualizadoEm',now(),'bancoBytes',pg_catalog.pg_database_size(current_database()),
    'importacaoAtiva',coalesce((select (config->>'ativo')::boolean from public.integracoes_config where provedor='rd_station' and funcao='importacao'),false),
    'politicas',(select coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) from sra_internal.scheduler_policy p),
    'requisicoes24h',(select count(*) from sra_internal.scheduler_requests where dispatched_at>now()-interval '24 hours'),
    'falhas24h',(select count(*) from sra_internal.scheduler_requests where dispatched_at>now()-interval '24 hours' and error_code is not null),
    'cronUltimaHora',(select count(*) from cron.job_run_details where start_time>now()-interval '1 hour'),
    'alertas',(select coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) from (select path,code,occurrences,created_at,last_seen_at from sra_internal.scheduler_alerts order by id desc limit 20) a),
    'ultimaImportacao',(select jsonb_build_object('status',status,'iniciadoEm',iniciado_em,'concluidoEm',concluido_em,'totais',totais,'temErro',erro is not null) from public.integracao_importacoes where provedor='rd_station' order by iniciado_em desc limit 1),
    'espelho',jsonb_build_object('negociacoes',(select count(*) from public.crm_rd_negociacoes),'contatos',(select count(*) from public.crm_rd_contatos)),
    'filaPendente',(select count(*) from public.integracao_fila where provedor='rd_station' and estado in ('pendente','processando'))
  );
end;
$$;

create or replace function public.cron_limpar_historico()
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sra_internal.scheduler_check();
  delete from cron.job_run_details where end_time<now()-interval '3 days';
  delete from net._http_response where created<now()-interval '1 day';
  delete from sra_internal.scheduler_requests where checked_at is not null and dispatched_at<now()-interval '7 days';
  delete from sra_internal.scheduler_alerts where last_seen_at<now()-interval '30 days';
  delete from sra_internal.scheduler_samples where hour<now()-interval '7 days';
end;
$$;

revoke all on function sra_internal.scheduler_alert(text,text),sra_internal.scheduler_check(),sra_internal.scheduler_allowed(text),sra_internal.scheduler_dispatch(text) from public,anon,authenticated,service_role;
revoke all on function public.integracoes_monitoramento(),public.integracoes_disparar_sync(),public.integracoes_disparar_continuacao_crm(),public.integracoes_disparar_fila_rd(),public.integracao_fila_rd_ao_inserir(),public.cron_limpar_historico() from public,anon,authenticated;
grant execute on function public.integracoes_monitoramento() to service_role;
