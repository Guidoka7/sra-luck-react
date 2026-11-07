-- PLANO DE PRÉ-CORTE DO RD — NÃO APLICAR DIRETAMENTE NA PRODUÇÃO.
-- REQUISITOS: BACKUP RESTAURADO EM CLONE, JANELA APROVADA, ORÇAMENTO DE RD.
-- Etapa 1/3: CONGELAR SOMENTE A ROTA DEDICADA DO CRM, não o pré-cadastro.
-- Etapa 2/3: executar proposta_correcao_dispatch_crm_NAO_APLICAR.sql após testar.
-- Etapa 3/3: comprovar versão, grants e callbacks; só então despausar
-- em mudança OPERACIONAL EXPLÍCITA e monitorada. NÃO DESPAUSAR AUTOMATICAMENTE.

begin;

do $preflight$
declare
  cfg sra_internal.scheduler_policy%rowtype;
begin
  select * into cfg from sra_internal.scheduler_policy
  where path='/api/cron/integracoes/crm'
  for update;
  if not found
     or cfg.daily_limit <> 24
     or cfg.min_interval_seconds <> 120
     or cfg.manual_pause is true
     or cfg.paused_until is not null then
    raise exception 'POLITICA_CRM_DIVERGENTE: revisar e replanejar o corte';
  end if;
  -- Confere função antiga antes de mudar controle de tráfego.
  if pg_catalog.md5(pg_get_functiondef('public.integracoes_disparar_continuacao_crm()'::regprocedure))
     <> '43edcbc71833bc1b7c473d43202d6fbd' then
    raise exception 'FUNCAO_CRM_DIVERGENTE: não preparar sem analisar nova versão';
  end if;
end;
$preflight$;

update sra_internal.scheduler_policy
set manual_pause=true,
    pause_reason='HOMOLOGACAO_CRM_DESPACHO_ISOLADO',
    min_interval_seconds=3600
where path='/api/cron/integracoes/crm';

do $postflight$
begin
  if not exists (
    select 1 from sra_internal.scheduler_policy
    where path='/api/cron/integracoes/crm'
      and daily_limit=24 and min_interval_seconds=3600
      and manual_pause=true
  ) then
    raise exception 'ROLL_OUT_CRM_PAUSA_FALHOU';
  end if;
end;
$postflight$;

commit;

-- NENHUMA chamada HTTP é feita pelo script.
-- A rota permanece pausada ao final. O release exige ativação separada.
