-- Estrutura do banco de produção do app Sra. Luck (projeto antigo sbohknqapprimtspczio), lida do catálogo em 08/12/2026.
-- Só estrutura, nenhum dado. Ordem de aplicação: 00 → 05. Views.

set search_path = public, extensions;

create or replace view public.vw_notificacoes_resumo with (security_invoker=on) as
 SELECT date(created_at) AS data,
    tipo,
    count(*) AS total,
    count(*) FILTER (WHERE status = 'enviada'::text) AS enviadas,
    count(*) FILTER (WHERE status = 'falha'::text) AS falhas,
    round(count(*) FILTER (WHERE status = 'enviada'::text)::numeric / NULLIF(count(*), 0)::numeric * 100::numeric, 1) AS taxa_sucesso
   FROM notificacao_agendadas
  GROUP BY (date(created_at)), tipo
  ORDER BY (date(created_at)) DESC;

create or replace view public.vw_vendas_validas_bi with (security_invoker=on) as
 SELECT v.id,
    v.rd_station_id,
    v.cliente_id,
    v.vendedora_id,
    v.data_venda,
    COALESCE(c.valor_contrato, v.valor_contrato) AS valor_contrato
   FROM novas_vendas v
     LEFT JOIN clientes c ON c.id = v.cliente_id
  WHERE v.rd_status = 'won'::text AND v.rd_excluido_em IS NULL AND rd_cpf_valido(COALESCE(c.cpf, v.cpf)) AND COALESCE(c.valor_contrato, v.valor_contrato, 0::numeric) > 0::numeric AND NOT (EXISTS ( SELECT 1
           FROM integracao_pendencias p
          WHERE p.nova_venda_id = v.id AND p.estado = 'aberta'::text));
;
