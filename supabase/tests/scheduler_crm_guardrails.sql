begin;


do $test$
declare v_id bigint; v_path text:='/api/cron/integracoes/crm';
begin
  if sra_internal.scheduler_allowed('/url-nao-permitida') then raise exception 'URL fora da allowlist aceita'; end if;
  if not sra_internal.scheduler_allowed(v_path) then raise exception 'Caminho válido inicialmente bloqueado'; end if;
  update sra_internal.scheduler_policy set manual_pause=true where path=v_path;
  if sra_internal.scheduler_allowed(v_path) then raise exception 'Pausa manual ignorada'; end if;
  update sra_internal.scheduler_policy set manual_pause=false, paused_until=now()+interval '1 hour' where path=v_path;
  if sra_internal.scheduler_allowed(v_path) then raise exception 'Circuit breaker ignorado'; end if;
  update sra_internal.scheduler_policy set paused_until=null,last_dispatch_at=now() where path=v_path;
  if sra_internal.scheduler_allowed(v_path) then raise exception 'Debounce ignorado'; end if;
  update sra_internal.scheduler_policy set last_dispatch_at=null,daily_limit=1 where path=v_path;
  insert into sra_internal.scheduler_requests(request_id,path,checked_at,status_code) values(-1,v_path,now(),200);
  if sra_internal.scheduler_allowed(v_path) then raise exception 'Limite diário ignorado'; end if;
  delete from sra_internal.scheduler_requests where request_id=-1;
  update sra_internal.scheduler_policy set daily_limit=24 where path=v_path;
  -- A ausência de resposta depois de 2 min é falha, mesmo com cron verde.
  insert into sra_internal.scheduler_requests(request_id,path,dispatched_at) values(-2,v_path,now()-interval '3 minutes');
  perform sra_internal.scheduler_check();
  if (select error_code from sra_internal.scheduler_requests where request_id=-2) is distinct from 'HTTP_SEM_RESPOSTA' then raise exception 'Falha HTTP não detectada'; end if;
  -- Respostas simuladas existem apenas nesta transação de teste e são apagadas pelo rollback.
  update sra_internal.scheduler_policy set consecutive_failures=0 where path=v_path;
  insert into net._http_response(id,status_code,timed_out,content)
  select n,503,false,'{}' from generate_series(-10,-8) n;
  insert into sra_internal.scheduler_requests(request_id,path)
  select n,v_path from generate_series(-10,-8) n;
  perform sra_internal.scheduler_check();
  if (select paused_until from sra_internal.scheduler_policy where path=v_path) is null then raise exception 'Três falhas não iniciaram cooldown'; end if;
  insert into net._http_response(id,status_code,timed_out,content) values(-20,401,false,'{}');
  insert into sra_internal.scheduler_requests(request_id,path) values(-20,v_path);
  perform sra_internal.scheduler_check();
  if not (select manual_pause from sra_internal.scheduler_policy where path=v_path) then raise exception '401 não interrompeu o agendador'; end if;
  if has_function_privilege('anon','public.integracoes_monitoramento()','execute') then raise exception 'Monitor público'; end if;
  if has_schema_privilege('anon','sra_internal','usage') then raise exception 'Schema privado exposto'; end if;
  if public.integracoes_crm_ha_trabalho() then raise exception 'Importação desligada detectada como trabalho'; end if;
end;
$test$;
rollback;
select 'guardrails_validated_and_rolled_back' as validation;
