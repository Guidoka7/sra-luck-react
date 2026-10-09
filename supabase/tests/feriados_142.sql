-- Teste da migration_142 (feriados na contagem de dias úteis). Não grava nada.
-- psql <db-qa> -v ON_ERROR_STOP=1 -f supabase/tests/feriados_142.sql
\set ON_ERROR_STOP on
begin;

do $$
begin
  assert public.domingo_de_pascoa(2026) = date '2026-04-05', 'Páscoa 2026';
  assert public.domingo_de_pascoa(2027) = date '2027-03-28', 'Páscoa 2027';
  assert public.feriado_nacional(date '2026-02-16') and public.feriado_nacional(date '2026-02-17'), 'Carnaval 2026';
  assert public.feriado_nacional(date '2026-04-03'), 'Sexta-feira Santa 2026';
  assert public.feriado_nacional(date '2026-06-04'), 'Corpus Christi 2026';
  assert public.feriado_nacional(date '2026-10-12'), 'Nossa Senhora Aparecida';
  assert public.feriado_nacional(date '2026-11-20') and not public.feriado_nacional(date '2023-11-20'), '20/11 só desde 2024';
  assert not public.feriado_nacional(date '2026-02-18'), 'Quarta-feira de Cinzas é dia útil';
  assert not public.feriado_nacional(null), 'nulo não é feriado';
  assert not public.dia_util(date '2026-10-10') and public.dia_util(date '2026-10-09'), 'sábado x sexta';
  assert public.adicionar_dias_uteis(date '2026-11-13', 5) = date '2026-11-23', 'pula o 20/11';
  assert public.adicionar_dias_uteis(date '2026-10-09', 1) = date '2026-10-13', 'pula o fim de semana e o 12/10';
  assert public.adicionar_dias_uteis(date '2026-10-09', 0) = date '2026-10-09', 'zero dias';
  assert public.adicionar_dias_uteis(null, 3) is null, 'data nula';
  raise notice 'OK feriados_142';
end $$;

rollback;
