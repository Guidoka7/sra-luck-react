-- PROPOSTA DE PATCH PARA HOMOLOGAÇÃO. NÃO EXECUTADO EM PRODUÇÃO.
-- Corrige SOMENTE o caminho de despacho do pg_cron do RD Station.
-- Executar em clone isolado PRIMEIRO, com backup restaurado e janela aprovada.
-- Não é migration versionada; gerar nome via Supabase CLI antes de publicar.
--
-- Contexto (09/10/2026): public.integracoes_disparar_continuacao_crm() chamava
-- sra_internal.scheduler_dispatch('/api/cron/integracoes') (limite 2/dia),
-- mas o app possui /api/cron/integracoes/crm (política separada 24/dia).
-- O desvio causa competição com o agendador geral, sem continuar o CRM.
-- Este patch mantém AS MESMAS guardas, mesmo SECURITY DEFINER,
-- mesmo search_path, mesma chamada da fila e não altera cron.job nem policy.
--
-- CUIDADO: dirigir tráfego ao destino correto reativa chamadas até o limite
-- atual do scheduler (24/dia, 120 s mínimo). É obrigatório medir custos,
-- duração de lote e quota de RD/Supabase antes do deploy REAL.

begin;

do $preflight$
declare
  old_def text;
begin
  select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure)
    into old_def;
  if old_def not like '%sra_internal.scheduler_dispatch(''/api/cron/integracoes'')%' then
    raise exception 'DRIFT: a função atual não usa a rota geral esperada. Revisar manualmente; não aplicar patch';
  end if;
  if old_def not like '%perform public.integracoes_disparar_fila_rd();%'
     or old_def not like '%sra_internal.scheduler_check();%'
     or old_def not like '%crm_importacao_progresso%'
     or old_def not like '%SECURITY DEFINER%' then
    raise exception 'DRIFT: guardas da função diferem. Não aplicar patch';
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

  -- Preserva comportamento anterior: só avança importação ainda aberta.
  -- Contagens e espelho concluídos demandam guarda separada em outro PR.
  if v_progresso is null or v_progresso->>'concluidaEm' is not null then
    return;
  end if;

  -- ÚNICA mudança operacional pretendida: endpoint CRM, política própria.
  perform sra_internal.scheduler_dispatch('/api/cron/integracoes/crm');
end;
$function$;

-- Proteger SECURITY DEFINER em public. Preserva acesso do dono/pg_cron.
revoke all on function public.integracoes_disparar_continuacao_crm()
  from public, anon, authenticated;

do $postflight$
declare new_def text;
begin
  select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure)
    into new_def;
  if new_def not like '%sra_internal.scheduler_dispatch(''/api/cron/integracoes/crm'')%'
     or new_def like '%sra_internal.scheduler_dispatch(''/api/cron/integracoes'')%' then
    raise exception 'PATCH_NAO_CONFIRMADO: função ainda usa o endpoint antigo';
  end if;
  if has_function_privilege('anon', 'public.integracoes_disparar_continuacao_crm()', 'EXECUTE')
     or has_function_privilege('authenticated','public.integracoes_disparar_continuacao_crm()','EXECUTE') then
    raise exception 'PERMISSAO_INSEGURA: função exposta às roles públicas';
  end if;
end;
$postflight$;

commit;

-- NÃO EXECUTAR por conta própria neste momento: faltam backup/restore,
-- janela de publicação, análise de custo e rollback validado.
