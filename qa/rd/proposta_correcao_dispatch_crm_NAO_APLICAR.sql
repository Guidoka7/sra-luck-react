-- PROPOSTA DE PATCH PARA HOMOLOGAÇÃO. NÃO EXECUTADO EM PRODUÇÃO.
-- Corrige rota e guarda de trabalho do pg_cron do RD Station.
-- Executar em clone isolado PRIMEIRO, com backup restaurado e janela aprovada.
-- Não é migration versionada; gerar nome via Supabase CLI antes de publicar.
--
-- Contexto (09/10/2026): public.integracoes_disparar_continuacao_crm() chamava
-- sra_internal.scheduler_dispatch('/api/cron/integracoes') (limite 2/dia),
-- mas o app possui /api/cron/integracoes/crm (política separada 24/dia).
-- O desvio causa competição com o agendador geral, sem continuar o CRM.
-- Além da rota, substitui a GUARDA que olhava apenas o progresso
-- da importação pela função existente public.integracoes_crm_ha_trabalho(),
-- que também considera contagens, espelho e origem ainda pendentes.
-- Preserva ativação do RD, security definer, search_path, chamada da fila,
-- cron.job e limites de policy. Mais trabalho poderá avançar dentro da quota.
--
-- CUIDADO: dirigir tráfego ao destino correto reativa chamadas até o limite
-- atual do scheduler (24/dia, 120 s mínimo): patch exige PREPARO para
-- pausa da rota CRM e intervalo >=3600 s antes de iniciar. Medir custos,
-- duração de lote e quota de RD/Supabase antes do deploy REAL.

begin;

do $preflight$
declare
  old_def text;
begin
  select pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure)
    into old_def;
  -- Hash do DDL observado no Supabase de produção em 09/10/2026;
  -- abortar se qualquer outra migration ou mudança manual tiver alterado a função.
  if pg_catalog.md5(old_def) <> '43edcbc71833bc1b7c473d43202d6fbd' then
    raise exception 'DRIFT_DDL: versão SQL alterada desde a auditoria; abortar migração';
  end if;
  -- CORTA CARGA antes do deploy. A política atual de produção é 24/dia
  -- e 120 s, que pode esgotar 24 disparos em cerca de 6 horas com cron 15m.
  -- Um rollout seguro exige a rota CRM PAUSADA e um intervalo de >= 1 hora,
  -- aprovados e preparados previamente em mudança independente.
  if not exists (
    select 1 from sra_internal.scheduler_policy
    where path='/api/cron/integracoes/crm'
      and manual_pause is true
      and daily_limit between 1 and 24
      and min_interval_seconds >= 3600
  ) then
    raise exception 'CRM_ROLLOUT_NOT_READY: pausar a rota CRM e configurar <=24/dia, intervalo >=3600s, com aprovação antes do patch';
  end if;
  if old_def not like '%sra_internal.scheduler_dispatch(''/api/cron/integracoes'')%' then
    raise exception 'DRIFT: a função atual não usa a rota geral esperada. Revisar manualmente; não aplicar patch';
  end if;
  if old_def not like '%perform public.integracoes_disparar_fila_rd();%'
     or old_def not like '%sra_internal.scheduler_check();%'
     or old_def not like '%crm_importacao_progresso%'
     or old_def not like '%v_progresso->>''concluidaEm'' is not null%'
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

  -- Já existe no banco: respeita importação desativada, estado do provedor,
  -- progresso da importação, contagens incompletas, espelho e origem pendente.
  -- O código anterior parava quando as vendas terminavam, mesmo com espelho
  -- incompleto. Não contornar esta guarda nem liberar varredura ilimitada.
  if not public.integracoes_crm_ha_trabalho() then
    return;
  end if;

  -- Rota dedicada do CRM. A guarda ampliada está acima.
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
  if not exists (
    select 1 from sra_internal.scheduler_policy
    where path='/api/cron/integracoes/crm'
      and manual_pause is true
      and daily_limit between 1 and 24
      and min_interval_seconds >= 3600
  ) then
    raise exception 'CRM_ROLLOUT_POLICY_CHANGED: a rota CRM não permaneceu pausada com limites seguros';
  end if;
  if new_def not like '%public.integracoes_crm_ha_trabalho()%' then
    raise exception 'PATCH_NAO_CONFIRMADO: condição de espelho pendente ausente';
  end if;
  if has_function_privilege('anon', 'public.integracoes_disparar_continuacao_crm()', 'EXECUTE')
     or has_function_privilege('authenticated','public.integracoes_disparar_continuacao_crm()','EXECUTE')
     or not has_function_privilege('service_role','public.integracoes_disparar_continuacao_crm()','EXECUTE') then
    raise exception 'PERMISSAO_INSEGURA: perfil público exposto ou service_role bloqueado';
  end if;
end;
$postflight$;

commit;

-- NÃO EXECUTAR por conta própria neste momento: faltam backup/restore,
-- janela de publicação, análise de custo e rollback validado.
