-- Sra. Luck · Diagnóstico da cobertura RD Station no Supabase de produção
-- 09/10/2026. SOMENTE LEITURA. NÃO IMPORTA dados, não aciona cron,
-- não lê nome, CPF, e-mail, telefone, segredo, token ou mensagem de clientes.
-- Requer role administrativa de auditoria; executar no projeto correto
-- xkoewdrblitvzxqpnvfk (sra-luck-production).
--
-- Mantenha separados:
--  * catálogo crm_funis: todos os funis conhecidos pela API;
--  * config de importação: funis/etapas explicitamente selecionados;
--  * novas_vendas: pré-cadastro operacional;
--  * crm_rd_negociacoes: espelho/contagem ampla de todas as negociações;
--  * estado crm_contagens: posição e validade da varredura completa/incremental.
-- Não comparar totais como se fossem tabelas equivalentes.

with configuracao as (
  select
    config->>'ativo' as ativo,
    config->>'todosFunis' as todos_funis,
    config->>'status' as filtro_status,
    case when jsonb_typeof(config->'funis')='array'
         then jsonb_array_length(config->'funis') else 0 end as funis_selecionados
  from public.integracoes_config
  where provedor='rd_station' and funcao='importacao'
), catalogo as (
  select
    case when jsonb_typeof(dados->'funis')='array'
         then jsonb_array_length(dados->'funis') else 0 end as funis_conhecidos,
    atualizado_em as catalogo_atualizado
  from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_funis'
), contagem as (
  select
    dados->>'modo' as modo,
    dados->>'concluidaEm' as concluida_em,
    dados->>'ultimaCompletaEm' as ultima_completa_em,
    dados->>'iniciadaEm' as iniciada_em,
    dados->>'indice' as indice,
    erro as erro_catalogo,
    atualizado_em as atualizado_em
  from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_contagens'
), progresso as (
  select
    dados->>'iniciadaEm' as iniciada_em,
    dados->>'concluidaEm' as concluida_em,
    dados->>'indice' as indice,
    atualizado_em as atualizado_em
  from public.integracao_catalogos
  where provedor='rd_station' and chave='crm_importacao_progresso'
), espelho as (
  select count(*) as negociacoes, count(distinct pipeline_id) as funis_representados
  from public.crm_rd_negociacoes
), precadastro as (
  select
    count(*) as vendas,
    count(*) filter(where rd_station_id is not null) as vendas_com_id_rd,
    count(*) filter(where not exists(
      select 1 from public.crm_rd_negociacoes d where d.id=v.rd_station_id
    )) as vendas_ausentes_no_espelho
  from public.novas_vendas v
), pendencias as (
  select coalesce(jsonb_agg(
    jsonb_build_object('tipo',tipo,'estado',estado,'registros',total)
    order by total desc),'[]'::jsonb) resumo
  from (
    select tipo,estado,count(*) as total
    from public.integracao_pendencias
    where provedor='rd_station'
    group by tipo,estado
  ) p
), cron_qa as (
  select coalesce(jsonb_agg(
    jsonb_build_object('nome',j.jobname,'ativo',j.active,
      'programacao',j.schedule,
      'execucoes_72h',coalesce(x.total,0),
      'sucessos_sql_72h',coalesce(x.sucessos,0))
    order by j.jobname),'[]'::jsonb) info
  from cron.job j left join lateral (
    select count(*) filter(where start_time>=now()-interval '72 hours') total,
           count(*) filter(where start_time>=now()-interval '72 hours' and status='succeeded') sucessos
    from cron.job_run_details d where d.jobid=j.jobid
  ) x on true
  where j.jobname in ('integracoes-crm-continuacao','integracoes-sync-15min')
), despacho as (
  select
    count(*) filter(where path='/api/cron/integracoes/crm') as crm_requests_total,
    max(dispatched_at) filter(where path='/api/cron/integracoes/crm') as ultimo_crm_dispatch
  from sra_internal.scheduler_requests
), politica as (
  select daily_limit,min_interval_seconds,manual_pause,paused_until,
    last_dispatch_at,last_success_at,consecutive_failures
  from sra_internal.scheduler_policy
  where path='/api/cron/integracoes/crm'
)
select jsonb_build_object(
  'capturado_em',now(),
  'config_importacao',(select to_jsonb(configuracao) from configuracao),
  'catalogo_funis',(select to_jsonb(catalogo) from catalogo),
  'contagem_geral',(select to_jsonb(contagem) from contagem),
  'progresso_importacao',(select to_jsonb(progresso) from progresso),
  'espelho',(select to_jsonb(espelho) from espelho),
  'precadastro',(select to_jsonb(precadastro) from precadastro),
  'pendencias',(select resumo from pendencias),
  'pg_cron',(select info from cron_qa),
  'despachos_crm',(select to_jsonb(despacho) from despacho),
  'politica_crm',(select to_jsonb(politica) from politica)
) as diagnostico_rd;
