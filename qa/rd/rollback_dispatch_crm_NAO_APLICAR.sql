-- ROLLBACK PROPOSTO, NÃO EXECUTAR NA PRODUÇÃO SEM JANELA APROVADA.
-- Restaura a definição da rotina RD Station observada em 09/10/2026
-- NO PROJETO xkoewdrblitvzxqpnvfk (Sra. Luck Production).
-- ATENÇÃO: essa definição antiga compartilha a política de 2/dia da
-- rota genérica e deixa o espelho parar após encerrar a importação.
-- Usar somente para retornar ao comportamento anterior se a nova rota
-- provocar regressão. Não toca nos dados importados nem nos jobs de cron.
-- Capturar backup da definição real antes de qualquer release.

begin;

do $preflight$
declare current_def text;
begin
  select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure)
    into current_def;
  -- Nenhum retorno enquanto o despachante dedicado continuar ativo.
  if not exists (
    select 1 from sra_internal.scheduler_policy
    where path='/api/cron/integracoes/crm'
      and manual_pause is true
  ) then
    raise exception 'PAUSAR_CRM_ANTES_ROLLBACK: impedir requisições concorrentes';
  end if;
  if current_def not like '%sra_internal.scheduler_dispatch(''/api/cron/integracoes/crm'')%'
     or current_def not like '%public.integracoes_crm_ha_trabalho()%' then
    raise exception 'DRIFT_ROLLBACK: definição atual não coincide com a versão corrigida';
  end if;
end;
$preflight$;

create or replace function public.integracoes_disparar_continuacao_crm()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_progresso jsonb;
begin
  perform sra_internal.scheduler_check();
  perform public.integracoes_disparar_fila_rd();

  if not coalesce((
    select (config->>'ativo')::boolean
    from public.integracoes_config
    where provedor='rd_station' and funcao='importacao'
  ),false) then
    return;
  end if;

  if not coalesce((
    select ativo from public.integracoes_estado where provedor='rd_station'
  ),false) then
    return;
  end if;

  select dados into v_progresso
  from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_importacao_progresso';

  if v_progresso is null or v_progresso->>'concluidaEm' is not null then
    return;
  end if;

  perform sra_internal.scheduler_dispatch('/api/cron/integracoes');
end;
$function$;

revoke all on function public.integracoes_disparar_continuacao_crm()
  from public, anon, authenticated;

do $postflight$
declare restored text;
begin
  select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure)
    into restored;
  if restored not like '%scheduler_dispatch(''/api/cron/integracoes'')%'
    or restored like '%scheduler_dispatch(''/api/cron/integracoes/crm'')%'
    or restored not like '%v_progresso->>''concluidaEm'' is not null%'
    or has_function_privilege('anon','public.integracoes_disparar_continuacao_crm()','EXECUTE')
    or has_function_privilege('authenticated','public.integracoes_disparar_continuacao_crm()','EXECUTE')
    or not has_function_privilege('service_role','public.integracoes_disparar_continuacao_crm()','EXECUTE') then
    raise exception 'ROLLBACK_INVALIDO: definição ou permissões não correspondem ao baseline';
  end if;
end;
$postflight$;

commit;

-- NÃO EXECUTADO. Validar primeiro em clone, com backup/restauração.
