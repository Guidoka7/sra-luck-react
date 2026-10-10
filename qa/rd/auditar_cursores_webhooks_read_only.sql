-- QA RD Station: leitura AGREGADA do progresso real, sem clientes, tokens,
-- eventos individuais, IDs de negócios, nomes de contatos ou textos de webhook.
-- NÃO executa filas, NÃO reseta cursor, NÃO chama RD e NÃO escreve no banco.
-- Projeto esperado: xkoewdrblitvzxqpnvfk (sra-luck-production).

with marcadores as (
  select chave, atualizado_em, erro,
    dados->>'iniciadaEm' as iniciada_em,
    dados->>'concluidaEm' as concluida_em,
    dados->>'lidos' as lidos,
    dados->>'pagina' as pagina,
    dados->>'incompleta' as incompleta
  from public.integracao_catalogos
  where provedor='rd_station'
    and chave in ('crm_espelho_contatos_carga','crm_contagens','crm_importacao_progresso')
), fila as (
  select estado,count(*) total,
    count(*) filter (where created_at>=now()-interval '24 hours') as criadas_24h,
    count(*) filter (where estado='pendente' and proxima_tentativa_em<=now()) as vencidas
  from public.integracao_fila
  where provedor='rd_station' and operacao='webhook_negociacao'
  group by estado
), historico as (
  select origem,status,count(*) as execucoes,
    coalesce(sum((totais->>'criadas')::int),0) as criadas,
    coalesce(sum((totais->>'atualizadas')::int),0) as atualizadas
  from public.integracao_importacoes
  where provedor='rd_station'
    and iniciado_em>=now()-interval '24 hours'
  group by origem,status
)
select jsonb_build_object(
  'capturado_em',now(),
  'marcadores',coalesce((
    select jsonb_agg(jsonb_build_object('chave',chave,'atualizado_em',atualizado_em,
      'iniciada_em',iniciada_em,'concluida_em',concluida_em,
      'lidos',lidos,'pagina',pagina,'incompleta',incompleta,'erro',erro)
      order by chave)
    from marcadores
  ),'[]'::jsonb),
  'espelho',jsonb_build_object(
    'contatos',(select count(*) from public.crm_rd_contatos),
    'negociacoes',(select count(*) from public.crm_rd_negociacoes),
    'vendas_pre_cadastro',(select count(*) from public.novas_vendas)
  ),
  'fila_webhooks',coalesce((
    select jsonb_agg(jsonb_build_object('estado',estado,'total',total,
      'criadas_24h',criadas_24h,'vencidas',vencidas) order by estado)
    from fila
  ),'[]'::jsonb),
  'fila_sem_idempotencia',(
    select count(*) from public.integracao_fila
    where provedor='rd_station' and operacao='webhook_negociacao'
      and chave_idempotencia is null
  ),
  'execucoes_24h',coalesce((
    select jsonb_agg(jsonb_build_object('origem',origem,'status',status,
      'execucoes',execucoes,'criadas',criadas,'atualizadas',atualizadas)
      order by origem,status)
    from historico
  ),'[]'::jsonb)
) as auditoria_rd;

-- ATENÇÃO: ausência de criação/atualização em uma execução de webhook NÃO
-- indica necessariamente desperdício (evento deduplicado/ignorado é válido).
-- Estados de carga não concluídos não autorizam reset manual ou importação total.
