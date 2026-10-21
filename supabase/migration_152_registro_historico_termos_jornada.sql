-- migration_152_registro_historico_termos_jornada.sql
-- Depende da migration 151. NOVA RPC de certificação histórica no Admin.
-- Apenas fatos documentados. Não concede quitação nem libera agenda por si só.
-- Aplicar em QA e verificar notificações antes de qualquer produção.
begin;

create or replace function public.agenda_registrar_assinatura_historica(
  p_cliente_id uuid,
  p_data date,
  p_horario text,
  p_previsao date,
  p_referencia text,
  p_usuario text
) returns uuid
language plpgsql
security invoker
set search_path=public
as $fn$
declare
  v_cliente public.clientes%rowtype;
  v_atual public.agendamentos%rowtype;
  v_data_id uuid;
  v_id uuid;
  v_assinado_em timestamptz;
  v_hora time;
  v_hoje date := (timezone('America/Sao_Paulo',now()))::date;
begin
  if p_cliente_id is null or p_data is null
    or p_data > v_hoje
    or p_data < date '2000-01-01'
    or p_horario not in ('09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30')
  then raise exception 'DATA_HISTORICA_INVALIDA'; end if;
  if p_referencia is null or length(trim(p_referencia)) < 12 or length(trim(p_referencia)) > 300
     or p_usuario is null or p_usuario not like 'admin:%'
  then raise exception 'EVIDENCIA_HISTORICA_OBRIGATORIA'; end if;
  if p_previsao is null or p_previsao < v_hoje or p_previsao < p_data
  then raise exception 'PREVISAO_INVALIDA'; end if;

  select * into v_cliente from public.clientes
  where id=p_cliente_id for update;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADA'; end if;
  if v_cliente.status_revisao_financeira <> 'aprovada'
     or v_cliente.financeiro_confirmado_em is null
     or v_cliente.financeiro_saldo_restante is null
  then raise exception 'LEVANTAMENTO_NAO_CONCLUIDO'; end if;
  if not exists (
     select 1 from public.solicitacoes_liberacao_financeira
     where cliente_id=p_cliente_id and status in ('pendente','em_analise','aprovada')
  ) then raise exception 'FORMA_QUITACAO_NAO_ESCOLHIDA'; end if;

  select * into v_atual from public.agendamentos
  where cliente_id=p_cliente_id
    and status in ('confirmado','realizado')
  order by created_at desc limit 1 for update;
  v_hora := p_horario::time;
  v_assinado_em := (p_data + v_hora) at time zone 'America/Sao_Paulo';
  if found then
    if v_atual.termos_assinados_em is not null then
       raise exception 'ASSINATURA_JA_CONFIRMADA';
    end if;
    -- Não substituir silenciosamente um horário contratado de outra data.
    if (select d.data from public.datas d where d.id=v_atual.data_id) <> p_data
    then raise exception 'AGENDAMENTO_EXISTENTE_EM_OUTRA_DATA'; end if;
    if v_atual.horario_termos is not null and
       left(v_atual.horario_termos::text,5) <> p_horario
    then raise exception 'HORARIO_HISTORICO_DIVERGENTE'; end if;
    update public.agendamentos
    set status='realizado',comparecimento_status='compareceu',
        comparecimento_em=v_assinado_em,termos_assinados_em=v_assinado_em,
        updated_at=now()
    where id=v_atual.id returning id into v_id;
  else
    select id into v_data_id from public.datas where data=p_data for update;
    if not found then
      -- Data histórica permanece fechada: não publicamos disponibilidade no app.
      insert into public.datas(data,status,vagas_totais,fechamento_manual,horarios_liberados)
      values (p_data,'bloqueado',8,true,array[]::text[])
      returning id into v_data_id;
    end if;
    if exists (
      select 1 from public.agendamentos a
      where a.data_id=v_data_id and a.status in ('confirmado','realizado')
        and a.horario_termos=v_hora
    ) then raise exception 'HORARIO_HISTORICO_OCUPADO'; end if;
    insert into public.agendamentos(
      cliente_id,data_id,valor_contrato,status,horario_termos,
      comparecimento_status,comparecimento_em,termos_assinados_em,quitacao_status
    ) values (
      p_cliente_id,v_data_id,v_cliente.valor_contrato,'realizado',v_hora,
      'compareceu',v_assinado_em,v_assinado_em,'pendente'
    ) returning id into v_id;
  end if;

  -- Usa a validação ORIGINAL de previsão e do teto financeiro mensal.
  perform public.agenda_confirmar_previsao(v_id,p_previsao,p_usuario);
  insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes)
  values (p_usuario,'confirmou_assinatura_historica','agendamentos',v_id,
    jsonb_build_object('cliente_id',p_cliente_id,'assinatura_real_em',v_assinado_em,
      'previsao',p_previsao,'evidencia_referencia',trim(p_referencia),
      'origem','revisao_guiada_admin','quitacao_confirmada',false));
  return v_id;
end;
$fn$;

-- A função é invocada apenas pelo backend com credencial de serviço,
-- que já validou sessão administrativa e permissão de gestão da agenda.
revoke all on function public.agenda_registrar_assinatura_historica(uuid,date,text,date,text,text)
  from public,anon,authenticated;
grant execute on function public.agenda_registrar_assinatura_historica(uuid,date,text,date,text,text)
  to service_role;
commit;
