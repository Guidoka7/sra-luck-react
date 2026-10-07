-- migration_127 — linha do tempo da cliente para o Dev Console ("Atividade": Problemas | Deu certo).
--
-- Cada passo da cliente e do sistema vira um evento legível: "Maria entrou no app", "Maria tentou
-- entrar e não conseguiu: a data de nascimento não confere", "Maria anexou o comprovante",
-- "Agenda cirúrgica da Maria liberada" e alertas do tipo "liberada antes do processo".
--
--   resultado: ok (deu certo) | falha (a pessoa tentou e não conseguiu) | alerta (aconteceu fora da regra)
--
-- Sem CPF, data de nascimento, senha, token ou arquivo: só o motivo em texto e metadados técnicos.
-- Gravado pela App (login e ações da cliente) e por gatilhos do banco (liberação da agenda, parcelas).
-- Volume baixo (um evento por ação real); limpeza automática após 90 dias.
-- Rollback: supabase/rollback/migration_127_rollback.sql.

create table if not exists public.eventos_jornada (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  cliente_id uuid references public.clientes(id) on delete set null,
  ator text not null default 'cliente' check (ator in ('cliente', 'admin', 'sistema')),
  area text not null,
  acao text not null,
  resultado text not null check (resultado in ('ok', 'falha', 'alerta')),
  -- Frase sem o sujeito: "anexou o comprovante da parcela 3/12". A tela coloca o nome na frente.
  descricao text not null,
  motivo text,
  -- Quem é, quando não há cliente identificada (ex.: CPF não cadastrado → "***.***.*89-01").
  identificacao text,
  rota text,
  metodo text,
  status_http integer,
  request_id text,
  detalhes jsonb not null default '{}'::jsonb
);

create index if not exists idx_eventos_jornada_criado on public.eventos_jornada (criado_em desc);
create index if not exists idx_eventos_jornada_cliente on public.eventos_jornada (cliente_id, criado_em desc);
create index if not exists idx_eventos_jornada_resultado on public.eventos_jornada (resultado, criado_em desc);

alter table public.eventos_jornada enable row level security;
revoke all on public.eventos_jornada from anon, authenticated;
comment on table public.eventos_jornada is 'Linha do tempo legível da cliente (Dev Console). Sem CPF, data de nascimento, tokens ou arquivos. Acesso só pelo Worker/service_role.';

-- ------------------------------------------------------------------ agenda cirúrgica liberada

create or replace function public.eventos_jornada_agenda_liberada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prazo date;
  v_hoje date := (timezone('America/Sao_Paulo', now()))::date;
  v_problemas text[] := '{}';
begin
  if new.agenda_cirurgica_liberada_em is null or old.agenda_cirurgica_liberada_em is not null then
    return null;
  end if;

  if new.quitacao_status is distinct from 'paga' then
    v_problemas := v_problemas || 'o pagamento ainda não estava quitado';
  end if;
  if new.comparecimento_status is distinct from 'compareceu' then
    v_problemas := v_problemas || 'o comparecimento não estava confirmado';
  end if;
  if new.status not in ('confirmado', 'realizado') then
    v_problemas := v_problemas || format('o agendamento estava "%s"', new.status);
  end if;
  begin
    v_prazo := public.calcular_prazo_cirurgico_v46(new.comparecimento_em, new.quitacao_em, new.agenda_cirurgica_prazo_ajuste_dias);
  exception when others then
    v_prazo := null;
  end;
  if v_prazo is not null and v_hoje < v_prazo then
    v_problemas := v_problemas || format('o prazo de 5 dias úteis só vence em %s', to_char(v_prazo, 'DD/MM/YYYY'));
  end if;

  insert into public.eventos_jornada (cliente_id, ator, area, acao, resultado, descricao, motivo, detalhes)
  values (
    new.cliente_id, 'sistema', 'agenda', 'agenda_cirurgica_liberada',
    case when cardinality(v_problemas) > 0 then 'alerta' else 'ok' end,
    case when cardinality(v_problemas) > 0 then 'teve a agenda cirúrgica liberada antes do processo' else 'teve a agenda cirúrgica liberada' end,
    case when cardinality(v_problemas) > 0 then 'Liberada com ' || array_to_string(v_problemas, '; ') || '.' else null end,
    jsonb_build_object('agendamento_id', new.id, 'prazo', v_prazo)
  );
  return null;
exception when others then
  -- O registro nunca pode impedir a liberação.
  return null;
end;
$$;

revoke all on function public.eventos_jornada_agenda_liberada() from public, anon, authenticated;

drop trigger if exists trg_eventos_jornada_agenda_liberada on public.agendamentos;
create trigger trg_eventos_jornada_agenda_liberada
after update of agenda_cirurgica_liberada_em on public.agendamentos
for each row execute function public.eventos_jornada_agenda_liberada();

-- ------------------------------------------------------------------ parcelas pagas / estornadas

create or replace function public.eventos_jornada_parcela()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parcela text := coalesce(new.numero_parcela::text, '?') || '/' || coalesce(new.total_parcelas::text, '?');
begin
  if new.status = 'pago' and old.status is distinct from 'pago' then
    insert into public.eventos_jornada (cliente_id, ator, area, acao, resultado, descricao, detalhes)
    values (new.cliente_id, 'sistema', 'pagamento', 'parcela_paga', 'ok',
      format('teve a parcela %s confirmada como paga', v_parcela),
      jsonb_build_object('boleto_id', new.id, 'valor', new.valor));
  elsif old.status = 'pago' and new.status is distinct from 'pago' then
    insert into public.eventos_jornada (cliente_id, ator, area, acao, resultado, descricao, motivo, detalhes)
    values (new.cliente_id, 'sistema', 'pagamento', 'parcela_estornada', 'alerta',
      format('teve a parcela %s desmarcada como paga', v_parcela),
      format('A parcela voltou de "pago" para "%s".', new.status),
      jsonb_build_object('boleto_id', new.id, 'valor', new.valor));
  end if;
  return null;
exception when others then
  return null;
end;
$$;

revoke all on function public.eventos_jornada_parcela() from public, anon, authenticated;

drop trigger if exists trg_eventos_jornada_parcela on public.boletos;
create trigger trg_eventos_jornada_parcela
after update of status on public.boletos
for each row when (old.status is distinct from new.status)
execute function public.eventos_jornada_parcela();

-- ------------------------------------------------------------------ limpeza (junto da limpeza diária da migration_126)

create or replace function public.cron_limpar_historico()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from cron.job_run_details where end_time < now() - interval '3 days';
  delete from net._http_response where created < now() - interval '1 day';
  delete from public.eventos_jornada where criado_em < now() - interval '90 days';
end;
$$;

revoke all on function public.cron_limpar_historico() from public, anon, authenticated;
