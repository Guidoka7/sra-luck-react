-- Rollback da migration_142: dia útil volta a ser só segunda a sexta (definição da migration_028).
-- Os prazos calculados depois disso voltam a ignorar feriados; volte também src/lib/diasUteis.ts
-- no App, senão a tela e o banco passam a discordar nas semanas com feriado.
begin;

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
    if extract(isodow from resultado) between 1 and 5 then
      adicionados := adicionados + 1;
    end if;
  end loop;
  return resultado;
end;
$$;

revoke all on function public.adicionar_dias_uteis(date, integer) from public, anon, authenticated;
grant execute on function public.adicionar_dias_uteis(date, integer) to service_role;

drop function if exists public.dia_util(date);
drop function if exists public.feriado_nacional(date);
drop function if exists public.domingo_de_pascoa(integer);

commit;
