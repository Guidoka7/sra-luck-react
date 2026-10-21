-- migration_151_horarios_termos_por_data.sql
-- Agenda de assinatura: janelas de 30 minutos de 09:00 a 12:30.
-- Cada janela liberada permite 1 assinatura. A agenda cirurgica NAO e afetada.
-- Aplicar primeiro em QA. Deploy do frontend requer esta migration no projeto-alvo.
begin;

alter table public.datas
  add column if not exists horarios_liberados text[] not null
  default array['09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30']::text[];

-- Há datas legadas com capacidade superior às oito janelas válidas.
-- Ajuste conservador somente de datas futuras disponíveis. Se existir
-- qualquer dia com mais de oito reservas, abortar toda a migration para
-- revisão individual, sem apagar/cancelar nada.
do $qa_capacidade$
begin
  if exists (
    select 1 from public.datas d
    where d.data >= (timezone('America/Sao_Paulo', now()))::date
      and d.status = 'disponivel' and d.vagas_totais > 8
      and (select count(*) from public.agendamentos a
           where a.data_id = d.id and a.status in ('confirmado','realizado')) > 8
  ) then
    raise exception 'DATA_COM_MAIS_DE_OITO_RESERVAS: revisar antes da migracao';
  end if;
  update public.datas d
  set vagas_totais = 8
  where d.data >= (timezone('America/Sao_Paulo', now()))::date
    and d.status = 'disponivel'
    and d.vagas_totais > 8;
end;
$qa_capacidade$;

comment on column public.datas.horarios_liberados is
  'Horarios de assinatura explicitamente publicados no Admin para esta data; capacidade maxima de uma reserva por horario.';

-- RPCs antigas validam apenas ate 11:30 e incluem horarios da tarde.
-- Alterar SOMENTE a lista, preservando a implementacao vigente, auditoria
-- e verificacoes de capacidade. Abortamos se a assinatura nao for conhecida.
do $mig_horarios$
declare
  v_nome text;
  v_ddl text;
  v_novo text;
begin
  foreach v_nome in array array[
    'public.agendar_data(uuid,uuid,numeric,text)',
    'public.remarcar_agendamento_termos(uuid,uuid,text)'
  ] loop
    select pg_get_functiondef(to_regprocedure(v_nome)) into v_ddl;
    if v_ddl is null then raise exception 'RPC nao encontrada: %', v_nome; end if;
    v_novo := regexp_replace(
      v_ddl,
      $pattern$'11:30'[[:space:]]*,[[:space:]]*'14:00'[[:space:]]*,[[:space:]]*'14:30'[[:space:]]*,[[:space:]]*'15:00'[[:space:]]*,[[:space:]]*'15:30'[[:space:]]*,[[:space:]]*'16:00'[[:space:]]*,[[:space:]]*'16:30'$pattern$,
      $replacement$'11:30','12:00','12:30'$replacement$,
      'g'
    );
    if v_novo = v_ddl and not (
      position('12:00' in v_ddl) > 0 and position('12:30' in v_ddl) > 0
    ) then
      raise exception 'Horarios legados inesperados na RPC %, revisar no ambiente de QA', v_nome;
    end if;
    if v_novo <> v_ddl then execute v_novo; end if;
  end loop;
end;
$mig_horarios$;


create or replace function public.agenda_termos_horarios_validos(p_horarios text[])
returns boolean language sql immutable as $$
  select p_horarios is not null
    and p_horarios <@ array['09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30']::text[]
    and coalesce(array_length(p_horarios, 1), 0) =
      (select count(distinct hora) from unnest(p_horarios) as hora);
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'datas_horarios_termos_validos'
      and conrelid = 'public.datas'::regclass
  ) then
    alter table public.datas add constraint datas_horarios_termos_validos
      check (public.agenda_termos_horarios_validos(horarios_liberados));
  end if;
end $$;

-- Nao permite que o Admin despublique um horario com reserva vigente.
-- Reservas historicas anteriores as 09h ou posteriores a 12h30 sao preservadas.
create or replace function public.agenda_termos_proteger_horarios_publicados()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.vagas_totais < (
    select count(*) from public.agendamentos a
    where a.data_id = new.id and a.status in ('confirmado','realizado')
  ) then
    raise exception using errcode='P0001', message='CAPACIDADE_INFERIOR_RESERVAS';
  end if;
  if new.horarios_liberados is distinct from old.horarios_liberados and exists (
    select 1 from public.agendamentos a
    where a.data_id = new.id
      and a.status in ('confirmado','realizado')
      and left(a.horario_termos::text, 5) = any(old.horarios_liberados)
      and not (left(a.horario_termos::text, 5) = any(new.horarios_liberados))
  ) then
    raise exception using errcode='P0001', message='HORARIO_COM_AGENDAMENTO';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_datas_horarios_termos_protegidos on public.datas;
create trigger trg_datas_horarios_termos_protegidos
before update of horarios_liberados, vagas_totais on public.datas
for each row execute function public.agenda_termos_proteger_horarios_publicados();

-- Toda reserva, independentemente de vir do app, do Admin, de remarcacao
-- ou de uma RPC antiga, passa pelo mesmo bloqueio atomico.
create or replace function public.agenda_termos_validar_reserva_horario()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  v_data public.datas%rowtype;
  v_horario text;
  v_ocupadas integer;
  v_dia_ocupadas integer;
begin
  if new.status <> 'confirmado' then return new; end if;
  if tg_op = 'UPDATE' then
    if new.data_id is not distinct from old.data_id
      and new.horario_termos is not distinct from old.horario_termos
      and old.status = 'confirmado'
    then return new; end if;
  end if;

  v_horario := left(new.horario_termos::text, 5);
  select * into v_data from public.datas where id = new.data_id for update;
  if not found or v_data.status <> 'disponivel'
     or coalesce(v_data.fechamento_manual, false)
     or v_data.data < (timezone('America/Sao_Paulo', now()))::date
  then
    raise exception using errcode='P0001', message='DATA_INDISPONIVEL';
  end if;
  if v_horario is null or not (v_horario = any(v_data.horarios_liberados)) then
    raise exception using errcode='P0001', message='HORARIO_NAO_LIBERADO';
  end if;
  if v_data.data = (timezone('America/Sao_Paulo', now()))::date
     and v_horario <= to_char(timezone('America/Sao_Paulo', now()), 'HH24:MI')
  then
    raise exception using errcode='P0001', message='HORARIO_ENCERRADO';
  end if;

  select count(*) into v_ocupadas from public.agendamentos a
    where a.data_id = new.data_id
      and a.status in ('confirmado','realizado')
      and left(a.horario_termos::text,5) = v_horario
      and a.id is distinct from new.id;
  if v_ocupadas >= 1 then
    raise exception using errcode='P0001', message='HORARIO_ESGOTADO';
  end if;

  select count(*) into v_dia_ocupadas from public.agendamentos a
    where a.data_id = new.data_id
      and a.status in ('confirmado','realizado')
      and a.id is distinct from new.id;
  if v_dia_ocupadas >= v_data.vagas_totais then
    raise exception using errcode='P0001', message='VAGAS_ESGOTADAS';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agendamentos_horario_termos on public.agendamentos;
create trigger trg_agendamentos_horario_termos
before insert or update of data_id, horario_termos, status on public.agendamentos
for each row execute function public.agenda_termos_validar_reserva_horario();

create index if not exists idx_agendamentos_termos_horario_disponibilidade
  on public.agendamentos (data_id, horario_termos)
  where status in ('confirmado','realizado');

revoke all on function public.agenda_termos_proteger_horarios_publicados() from public, anon, authenticated;
revoke all on function public.agenda_termos_validar_reserva_horario() from public, anon, authenticated;
revoke all on function public.agenda_termos_horarios_validos(text[]) from public, anon, authenticated;
grant execute on function public.agenda_termos_horarios_validos(text[]) to service_role;

commit;
