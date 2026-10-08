-- migration_141 — mover a cliente de etapa pelo drawer (Processo).
--
-- Problema: a etapa da Central é derivada dos dados (etapaCentral no Worker):
--   1 sem solicitação · 2 solicitação feita · 3/4 termos agendados (antes/depois
--   do dia) · 5 cirurgia agendada. Quando a cliente já avançou e pede, por
--   exemplo, aumento de parcelas, a equipe não tinha como devolvê-la a uma
--   etapa anterior sem mexer no banco.
--
-- Agora: agenda_mover_etapa desfaz, em UMA transação e com auditoria, os dados
-- que colocam a cliente na etapa atual:
--   → 4 (de 5): desfaz a escolha da cirurgia (vaga volta para a agenda).
--   → 2 (de 3/4/5): cancela o agendamento (vaga dos termos volta, a cliente é
--     avisada pelo gatilho de sempre) e reabre o levantamento financeiro.
--   → 1 (de 2+): tudo acima e apaga a solicitação de liberação financeira.
--   → 2 (de 1): registra a solicitação em nome da cliente (sem exigir o mínimo).
-- A etapa 3 não é destino de volta: ela depende da data dos termos (Reagendar).
-- Demais avanços exigem a ação real da etapa (escolher data, registrar atendimento).
-- Processo concluído não é reaberto aqui.
--
-- Auditoria sem texto livre (LGPD): só o código do motivo.
-- Não destrutiva: só cria a função. Rollback: supabase/rollback/migration_141_rollback.sql.
-- Ordem de publicação: aplicar ANTES de promover o App que a chama.

create or replace function public.agenda_mover_etapa(
  p_cliente_id uuid,
  p_destino text,
  p_motivo text,
  p_usuario text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente public.clientes%rowtype;
  v_ag public.agendamentos%rowtype;
  v_data_termos date;
  v_hoje date := (timezone('America/Sao_Paulo', now()))::date;
  v_ordem text[] := array['preEligibility','financialReview','termsConfirmed','financialRelease','surgeryConfirmed'];
  v_atual text;
  v_i_atual int;
  v_i_destino int;
  v_cancelou uuid;
begin
  if nullif(btrim(coalesce(p_usuario, '')), '') is null then raise exception 'USUARIO_OBRIGATORIO'; end if;
  if p_motivo is null or p_motivo not in ('alteracao_parcelas', 'pedido_cliente', 'correcao_equipe', 'outro') then
    raise exception 'MOTIVO_INVALIDO';
  end if;
  v_i_destino := array_position(v_ordem, p_destino);
  if v_i_destino is null then raise exception 'ETAPA_INVALIDA'; end if;

  select * into v_cliente from public.clientes where id = p_cliente_id for update;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADA'; end if;

  -- Mesmo agendamento que a Central lê (o mais recente confirmado/realizado).
  select * into v_ag from public.agendamentos
  where cliente_id = p_cliente_id and status in ('confirmado', 'realizado')
  order by created_at desc limit 1
  for update;

  if found then
    if v_ag.processo_concluido_em is not null then raise exception 'PROCESSO_CONCLUIDO'; end if;
    select d.data into v_data_termos from public.datas d where d.id = v_ag.data_id;
    v_atual := case
      when v_ag.data_cirurgia is not null then 'surgeryConfirmed'
      when v_data_termos is not null and v_data_termos <= v_hoje then 'financialRelease'
      else 'termsConfirmed' end;
  elsif v_cliente.liberacao_financeira_solicitada_em is not null then
    v_atual := 'financialReview';
  else
    v_atual := 'preEligibility';
  end if;
  v_i_atual := array_position(v_ordem, v_atual);

  if v_i_destino = v_i_atual then raise exception 'ETAPA_INALTERADA'; end if;

  if v_i_destino > v_i_atual then
    -- Único avanço sem ação própria: a equipe solicita a liberação pela cliente.
    if not (v_atual = 'preEligibility' and p_destino = 'financialReview') then raise exception 'AVANCO_EXIGE_ACAO'; end if;
    update public.clientes set
      liberacao_financeira_solicitada_em = now(),
      data_atingiu_percentual = coalesce(data_atingiu_percentual, now()),
      status_revisao_financeira = coalesce(status_revisao_financeira, 'pendente'),
      updated_at = now()
    where id = p_cliente_id;
  else
    if p_destino = 'termsConfirmed' then raise exception 'ETAPA_DEPENDE_DATA_TERMOS'; end if;

    if p_destino = 'financialRelease' then
      -- Desfaz só a escolha da cirurgia; a agenda cirúrgica continua liberada.
      update public.agendamentos set
        data_cirurgia = null, horario_cirurgia = null, cirurgia_escolhida_em = null,
        valor_contrato_comprometido = null, updated_at = now()
      where id = v_ag.id;
      update public.clientes set status_cirurgia = 'nao_agendada', updated_at = now() where id = p_cliente_id;
    else
      -- Destino 1 ou 2: cancela o agendamento ativo e reabre o levantamento.
      if v_ag.id is not null then
        update public.agendamentos set
          status = 'cancelado',
          data_cirurgia = null, horario_cirurgia = null, cirurgia_escolhida_em = null,
          valor_contrato_comprometido = null, updated_at = now()
        where id = v_ag.id;
        update public.solicitacoes_liberacao_financeira set agendamento_id = null, updated_at = now()
        where agendamento_id = v_ag.id;
        v_cancelou := v_ag.id;
      end if;

      -- A forma de pagamento escolhida deixa de valer: novo levantamento, nova escolha.
      update public.solicitacoes_liberacao_financeira set status = 'recusada', updated_at = now()
      where cliente_id = p_cliente_id and status in ('pendente', 'em_analise', 'aprovada');

      update public.clientes set
        status_revisao_financeira = case when status_revisao_financeira is null then null else 'pendente'::status_revisao_financeira end,
        financeiro_confirmado_em = null,
        custeio_confirmado_em = null,
        status_cirurgia = 'nao_agendada',
        liberacao_financeira_solicitada_em = case when p_destino = 'preEligibility' then null else liberacao_financeira_solicitada_em end,
        updated_at = now()
      where id = p_cliente_id;
    end if;
  end if;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, case when v_i_destino > v_i_atual then 'avancou_etapa_processo' else 'voltou_etapa_processo' end,
    'clientes', p_cliente_id, jsonb_build_object(
      'de', v_atual,
      'para', p_destino,
      'motivo', p_motivo,
      'agendamento_cancelado_id', v_cancelou,
      'cirurgia_desfeita', p_destino = 'financialRelease'
    ));

  return p_destino;
end;
$$;

comment on function public.agenda_mover_etapa(uuid, text, text, text) is
  'Volta a cliente para uma etapa anterior (ou solicita a liberação por ela) com auditoria na mesma transação (migration_141).';

revoke all on function public.agenda_mover_etapa(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.agenda_mover_etapa(uuid, text, text, text) to service_role;
