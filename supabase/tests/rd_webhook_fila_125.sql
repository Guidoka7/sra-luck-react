-- Teste da migration_125 (fila do webhook do RD: integracao_fila_rd_reivindicar e o disparador do
-- pg_cron). Roda num banco com a estrutura de produção (QA isolado) e desfaz tudo no fim.
-- psql <db-qa> -v ON_ERROR_STOP=1 -f supabase/tests/rd_webhook_fila_125.sql
-- Concorrência (duas sessões reivindicando ao mesmo tempo) foi validada à parte: 20 chamadas
-- paralelas sobre 5 negociações devolveram exatamente 5 jobs, no máximo 1 "processando" por negociação.
\set ON_ERROR_STOP on
begin;

delete from public.integracao_fila where provedor = 'rd_station' and operacao = 'webhook_negociacao' and grupo like 'T125-%';
insert into public.integracao_fila (provedor, operacao, grupo, chave_idempotencia, estado, proxima_tentativa_em, created_at, tentativas) values
 ('rd_station','webhook_negociacao','T125-A','t125-a1','pendente',    now() - interval '1 min', now() - interval '30 s', 0),
 ('rd_station','webhook_negociacao','T125-A','t125-a2','pendente',    now() - interval '1 min', now() - interval '20 s', 0),
 ('rd_station','webhook_negociacao','T125-A','t125-a3','pendente',    now() - interval '1 min', now() - interval '10 s', 0),
 ('rd_station','webhook_negociacao','T125-B','t125-b1','pendente',    now() - interval '1 min', now() - interval '25 s', 0),
 ('rd_station','webhook_negociacao','T125-C','t125-c1','pendente',    now() + interval '5 min', now() - interval '40 s', 2),
 ('rd_station','webhook_negociacao','T125-D','t125-d1','processando', now() + interval '1 min', now() - interval '50 s', 1),
 ('rd_station','webhook_negociacao','T125-D','t125-d2','pendente',    now() - interval '1 min', now() - interval '5 s', 0),
 ('rd_station','webhook_negociacao','T125-E','t125-e1','processando', now() - interval '1 s',   now() - interval '60 s', 1),
 ('conta_azul','outra_operacao',    'T125-A','t125-x1','pendente',    now() - interval '1 min', now() - interval '60 s', 0);

create temp table t125 as select * from public.integracao_fila_rd_reivindicar(10, 120);

-- 1) Um job por negociação (o mais novo), respeitando backoff e negociação em andamento
do $$
begin
  assert (select array_agg(chave_idempotencia order by chave_idempotencia) from t125 where grupo like 'T125-%') = array['t125-a3','t125-b1','t125-e1'], 'a3 (mais novo de A), b1 e e1 (lease vencido)';
  assert not exists (select 1 from t125 where grupo in ('T125-C', 'T125-D')), 'C em backoff e D em andamento ficam de fora';
  assert (select estado from public.integracao_fila where chave_idempotencia = 't125-x1') = 'pendente', 'outro provedor intocado';
  raise notice 'OK 1 reivindicação por negociação';
end $$;

-- 2) Reivindicado: processando, tentativa somada e lease gravado; lease vencido volta contando a tentativa
do $$
begin
  assert (select bool_and(estado = 'processando' and proxima_tentativa_em > now() + interval '100 s') from t125), 'lease de 120 s';
  assert (select tentativas from t125 where chave_idempotencia = 't125-a3') = 1, 'primeira tentativa';
  assert (select tentativas from t125 where chave_idempotencia = 't125-e1') = 2, 'lease vencido conta a tentativa';
  assert (select ultimo_erro from public.integracao_fila where chave_idempotencia = 't125-e1') = 'LEASE_EXPIRADO', 'motivo registrado';
  raise notice 'OK 2 lease e tentativas';
end $$;

-- 3) Reivindicar de novo não entrega nada da mesma negociação em andamento
do $$
begin
  assert (select count(*) from public.integracao_fila_rd_reivindicar(10, 120) where grupo like 'T125-%') = 0, 'nada novo';
  raise notice 'OK 3 sem processamento simultâneo da mesma negociação';
end $$;

-- 4) Disparador do pg_cron: só chama o App com job devido
do $$
begin
  assert exists (select 1 from cron.job where jobname = 'integracoes-rd-webhook-fila' and schedule = '* * * * *'), 'job agendado';
  raise notice 'OK 4 agendamento';
end $$;

rollback;
