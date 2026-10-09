-- migration_142 — feriados nacionais e bancários na contagem de dias úteis do banco.
--
-- Decisão de 09/10/2026: "dia útil" é segunda a sexta, exceto os feriados nacionais e bancários:
-- os fixos, Carnaval (segunda e terça), Sexta-feira Santa, Corpus Christi e 20/11 a partir de 2024
-- (Lei 14.759/2023). É a mesma regra de src/lib/diasUteis.ts; mudar uma exige mudar a outra.
--
-- public.adicionar_dias_uteis (migration_028) mantém a assinatura e passa a pular esses feriados.
-- Ela calcula o prazo de liberação da agenda cirúrgica (calcular_prazo_cirurgico_v46, migration_094).
-- Prazos já gravados não mudam; os próximos cálculos passam a considerar feriados.
--
-- Teste: supabase/tests/feriados_142.sql. Rollback: supabase/rollback/migration_142_rollback.sql.

begin;

-- Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher).
create or replace function public.domingo_de_pascoa(p_ano integer)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  a integer; b integer; c integer; d integer; e integer; f integer;
  g integer; h integer; i integer; k integer; l integer; m integer;
begin
  if p_ano is null then return null; end if;
  a := p_ano % 19; b := p_ano / 100; c := p_ano % 100;
  d := b / 4; e := b % 4; f := (b + 8) / 25;
  g := (b - f + 1) / 3; h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  return make_date(p_ano, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end;
$$;

create or replace function public.feriado_nacional(p_data date)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ano integer;
  v_pascoa date;
  v_mes_dia integer;
begin
  if p_data is null then return false; end if;
  v_ano := extract(year from p_data)::integer;
  v_pascoa := public.domingo_de_pascoa(v_ano);
  v_mes_dia := extract(month from p_data)::integer * 100 + extract(day from p_data)::integer;
  return v_mes_dia in (101, 421, 501, 907, 1012, 1102, 1115, 1225)
    or (v_ano >= 2024 and v_mes_dia = 1120)
    or p_data in (v_pascoa - 48, v_pascoa - 47, v_pascoa - 2, v_pascoa + 60);
end;
$$;

create or replace function public.dia_util(p_data date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_data is not null
     and extract(isodow from p_data) between 1 and 5
     and not public.feriado_nacional(p_data);
$$;

create or replace function public.adicionar_dias_uteis(p_data date, p_dias integer)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare
  resultado date := p_data;
  adicionados integer := 0;
begin
  if p_data is null then return null; end if;
  if p_dias <= 0 then return resultado; end if;
  while adicionados < p_dias loop
    resultado := resultado + 1;
    if public.dia_util(resultado) then
      adicionados := adicionados + 1;
    end if;
  end loop;
  return resultado;
end;
$$;

revoke all on function public.domingo_de_pascoa(integer) from public, anon, authenticated;
revoke all on function public.feriado_nacional(date) from public, anon, authenticated;
revoke all on function public.dia_util(date) from public, anon, authenticated;
revoke all on function public.adicionar_dias_uteis(date, integer) from public, anon, authenticated;
grant execute on function public.domingo_de_pascoa(integer) to service_role;
grant execute on function public.feriado_nacional(date) to service_role;
grant execute on function public.dia_util(date) to service_role;
grant execute on function public.adicionar_dias_uteis(date, integer) to service_role;

commit;
