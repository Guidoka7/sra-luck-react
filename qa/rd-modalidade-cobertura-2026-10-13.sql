-- QA reproduzível, SOMENTE LEITURA. Não exporta clientes, nomes, IDs nem payload.
-- Objetivo: comprovar mapeamento RD e cobertura real do marketing antes de homologar.
-- Não transforma ou retroalimenta o histórico; nenhuma DML neste arquivo.

SELECT versao AS versao_mapeamento,
  jsonb_array_length(config->'funis') AS total_funis,
  (SELECT count(*) FROM jsonb_array_elements(config->'funis') f
     WHERE f->'mapeamento'->>'tipo_venda'='deal:tipo-de-agendamento-presencial-ou-online')
  AS funis_com_campo_exato,
  (SELECT count(*) FROM jsonb_array_elements(config->'funis') f
     WHERE f->'mapeamento'->>'tipo_venda'='ignorar') AS funis_ignorando
FROM public.integracoes_config WHERE provedor='rd_station' AND funcao='importacao';

SELECT count(*)::bigint AS total_vendas,
  count(*) FILTER (WHERE nullif(trim(tipo_venda),'') IS NOT NULL)::bigint AS tipo_venda_persistido,
  count(*) FILTER (WHERE lower(trim(payload_original->'custom_fields'->>'tipo-de-agendamento-presencial-ou-online')) IN ('online','on-line','virtual','remoto'))::bigint AS disponiveis_online,
  count(*) FILTER (WHERE lower(trim(payload_original->'custom_fields'->>'tipo-de-agendamento-presencial-ou-online'))='presencial')::bigint AS disponiveis_presencial
FROM public.novas_vendas;

SELECT count(*) FILTER(WHERE rd_status='won')::bigint AS negocios_ganhos_rd,
  count(*) FILTER(WHERE cliente_id IS NOT NULL)::bigint AS negocios_vinculados,
  count(*) FILTER(WHERE rd_status='won' AND cliente_id IS NOT NULL AND rd_station_id IS NOT NULL)::bigint AS ganhos_vinculados_a_cliente
FROM public.novas_vendas;

SELECT count(*)::bigint AS total_clientes,
  count(*) FILTER(WHERE uf_origem IS NOT NULL AND nullif(trim(uf_origem),'') IS NOT NULL
    AND cidade_origem IS NOT NULL AND nullif(trim(cidade_origem),'') IS NOT NULL)::bigint AS clientes_com_localizacao
FROM public.clientes;
