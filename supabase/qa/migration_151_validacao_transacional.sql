-- QA EXCLUSIVO: executar apenas em branch/banco de testes. NUNCA em produção.
-- Pré-requisito: migration_151_horarios_termos_por_data.sql aplicada.
-- Ensaio transacional: todos os dados sintéticos são revertidos no final.
begin;
set local statement_timeout='25s';
set local lock_timeout='5s';

do $qa$
declare
  d date := timezone('America/Sao_Paulo',now())::date + 1000;
  dia_id uuid;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  reserva_id uuid;
  ddl text;
  nome_funcao text;
begin
  if to_regclass('public.datas') is null or to_regclass('public.agendamentos') is null
     or to_regclass('public.clientes') is null then
    raise exception 'QA: tabelas principais ausentes';
  end if;
  if not exists(select 1 from information_schema.columns
                where table_schema='public' and table_name='datas'
                  and column_name='horarios_liberados') then
    raise exception 'QA: migration 151 nao aplicada (horarios_liberados)';
  end if;
  if not public.agenda_termos_horarios_validos(array['09:00','12:30']) then
    raise exception 'QA: horarios validos recusados';
  end if;
  if public.agenda_termos_horarios_validos(array['09:00','09:00'])
     or public.agenda_termos_horarios_validos(array['14:00'])
     or public.agenda_termos_horarios_validos(array['08:30']) then
    raise exception 'QA: horario invalido ou duplicado aceito';
  end if;

  foreach nome_funcao in array array[
    'public.agendar_data(uuid,uuid,numeric,text)',
    'public.remarcar_agendamento_termos(uuid,uuid,text)'
  ] loop
    select pg_get_functiondef(to_regprocedure(nome_funcao)) into ddl;
    if ddl is null or position('12:30' in ddl) = 0 then
      raise exception 'QA: RPC sem 12h30: %', nome_funcao;
    end if;
  end loop;

  while exists(select 1 from public.datas where data=d) loop
    d:=d+1;
  end loop;
  insert into public.datas(data,status,vagas_totais,fechamento_manual,horarios_liberados)
    values(d,'disponivel',2,false,array['09:00','12:30'])
    returning id into dia_id;
  insert into public.clientes(nome_completo,valor_contrato,quantidade_parcelas)
    values('QA INTERNO - SLOT 0900',1000,12) returning id into c1;
  insert into public.clientes(nome_completo,valor_contrato,quantidade_parcelas)
    values('QA INTERNO - SLOT 1230',1000,12) returning id into c2;
  insert into public.clientes(nome_completo,valor_contrato,quantidade_parcelas)
    values('QA INTERNO - TENTATIVAS BLOQUEADAS',1000,12) returning id into c3;

  insert into public.agendamentos(cliente_id,data_id,valor_contrato,horario_termos,status)
    values(c1,dia_id,1000,'09:00','confirmado') returning id into reserva_id;
  insert into public.agendamentos(cliente_id,data_id,valor_contrato,horario_termos,status)
    values(c2,dia_id,1000,'12:30','confirmado');

  -- Nunca aceitar duas clientes no mesmo horário, mesmo em inserts diretos.
  begin
    insert into public.agendamentos(cliente_id,data_id,valor_contrato,horario_termos,status)
      values(c3,dia_id,1000,'09:00','confirmado');
    raise exception 'QA_FALHOU: permitiu duas reservas em 09h00';
  exception when others then
    if sqlerrm not like '%HORARIO_ESGOTADO%' then raise; end if;
  end;

  -- Não criar reserva em janela não liberada.
  begin
    insert into public.agendamentos(cliente_id,data_id,valor_contrato,horario_termos,status)
      values(c3,dia_id,1000,'11:00','confirmado');
    raise exception 'QA_FALHOU: horario nao publicado aceito';
  exception when others then
    if sqlerrm not like '%HORARIO_NAO_LIBERADO%' then raise; end if;
  end;

  -- Nenhum horário fora de 09h-12h30, mesmo com agendamentos antigos na base.
  begin
    insert into public.agendamentos(cliente_id,data_id,valor_contrato,horario_termos,status)
      values(c3,dia_id,1000,'14:00','confirmado');
    raise exception 'QA_FALHOU: horario vespertino aceito';
  exception when others then
    if sqlerrm not like '%HORARIO_NAO_LIBERADO%' then raise; end if;
  end;

  -- Não retirar janela já reservada do calendário.
  begin
    update public.datas set horarios_liberados=array['09:00'] where id=dia_id;
    raise exception 'QA_FALHOU: despublicou janela ocupada';
  exception when others then
    if sqlerrm not like '%HORARIO_COM_AGENDAMENTO%' then raise; end if;
  end;

  -- Não reduzir capacidade abaixo das reservas existentes.
  begin
    update public.datas set vagas_totais=1 where id=dia_id;
    raise exception 'QA_FALHOU: reduziu capacidade abaixo de 2 reservas';
  exception when others then
    if sqlerrm not like '%CAPACIDADE_INFERIOR_RESERVAS%' then raise; end if;
  end;

  if (select count(*) from public.agendamentos where data_id=dia_id and status='confirmado')<>2 then
    raise exception 'QA_FALHOU: contagem inesperada de reservas';
  end if;
  raise notice 'QA_151_PASSOU: 09:00,12:30, bloqueios e capacidade conferidos; alteracoes serao revertidas';
end;
$qa$;

-- Este rollback é obrigatório. A validação NÃO cria clientes reais.
rollback;
