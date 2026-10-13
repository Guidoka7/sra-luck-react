-- migration_146_plano_primeira_parcela_em_aberto.sql
-- V2 aditiva, exigida para reagendamentos e novo parcelamento em aberto.
-- Não aplicada neste PR: requer homologação em ambiente isolado.
-- Preserva parcelas pagas/em conferência e não altera datas já quitadas.
-- A carta entra na mesma transação, sem atualização parcial na falha.


create or replace function public.salvar_plano_financeiro_cliente_v2(
  p_cliente_id uuid,
  p_quantidade integer,
  p_valor_parcela numeric default null,
  p_primeiro_vencimento date default null,
  p_taxa_percentual numeric default null,
  p_recalcular_abertas boolean default true,
  p_valor_contrato numeric default null,
  p_parcelas_em_aberto integer default null
)
returns setof public.boletos
language plpgsql
set search_path = public
as $$
declare
  v_cliente record;
  v_tem_existentes boolean := false;
  v_anchor_data date;
  v_anchor_numero integer;
  v_max_protegida integer := 0;
  v_valor numeric(12,2);
  v_numero integer;
  v_parcela public.boletos%rowtype;
  v_vencimento date;
  v_mes date;
  v_primeiro_atualizado date;
  v_quantidade_efetiva integer;
  v_protegidas integer := 0;
begin
  v_quantidade_efetiva := p_quantidade;
  if v_quantidade_efetiva is null or v_quantidade_efetiva < 1 or v_quantidade_efetiva > 240 then
    raise exception 'A quantidade de parcelas deve estar entre 1 e 240';
  end if;

  if p_primeiro_vencimento is not null and not p_recalcular_abertas then
    raise exception 'Não é possível informar data sem recalcular parcelas em aberto';
  end if;
  if p_valor_contrato is not null and p_valor_contrato <= 0 then
    raise exception 'Valor da carta de crédito inválido';
  end if;
  if p_taxa_percentual is not null and (p_taxa_percentual < 0 or p_taxa_percentual > 999.99) then
    raise exception 'Taxa administrativa inválida';
  end if;

  select id, valor_contrato, custo_total, taxa_administrativa_percentual, quantidade_parcelas
    into v_cliente
  from public.clientes
  where id = p_cliente_id
  for update;

  if not found then
    raise exception 'Cliente não encontrada';
  end if;

  -- A carta e o cronograma são alterados na mesma transação.
  if p_valor_contrato is not null then
    update public.clientes set valor_contrato = p_valor_contrato where id = p_cliente_id;
    select id, valor_contrato, custo_total, taxa_administrativa_percentual, quantidade_parcelas
      into v_cliente from public.clientes where id = p_cliente_id;
  end if;

  if p_taxa_percentual is not null then
    update public.clientes
       set taxa_administrativa_percentual = p_taxa_percentual
     where id = p_cliente_id;

    select id, valor_contrato, custo_total, taxa_administrativa_percentual, quantidade_parcelas
      into v_cliente
    from public.clientes
    where id = p_cliente_id;
  end if;

  select exists(select 1 from public.boletos where cliente_id = p_cliente_id)
    into v_tem_existentes;

  -- Novo parcelamento representa somente parcelas futuras; protegidas somam ao total.
  -- Cálculo no banco evita corrida entre pagamento e edição e rejeita 240+.
  if p_parcelas_em_aberto is not null then
    if not v_tem_existentes then
      raise exception 'Novo parcelamento exige plano existente';
    end if;
    if p_parcelas_em_aberto < 1 or p_parcelas_em_aberto > 240 then
      raise exception 'Novo parcelamento deve ter entre 1 e 240 parcelas em aberto';
    end if;
    perform 1 from public.boletos where cliente_id = p_cliente_id for update;
    select count(*)::integer into v_protegidas
    from public.boletos
    where cliente_id = p_cliente_id and status in ('pago','pendente_confirmacao');
    v_quantidade_efetiva := v_protegidas + p_parcelas_em_aberto;
    if v_quantidade_efetiva > 240 then
      raise exception 'A soma das parcelas protegidas com o novo parcelamento supera 240';
    end if;
  end if;

  select coalesce(max(numero_parcela), 0)
    into v_max_protegida
  from public.boletos
  where cliente_id = p_cliente_id
    and status in ('pago', 'pendente_confirmacao');

  if v_quantidade_efetiva < v_max_protegida then
    raise exception 'Não é possível reduzir para % parcelas: existe parcela paga ou em conferência até a parcela %', v_quantidade_efetiva, v_max_protegida;
  end if;

  if p_valor_parcela is not null then
    if p_valor_parcela <= 0 then
      raise exception 'Valor da parcela inválido';
    end if;
    v_valor := round(p_valor_parcela, 2);
  else
    select valor
      into v_valor
    from public.boletos
    where cliente_id = p_cliente_id
      and status <> 'pago'
      and valor > 0
    order by numero_parcela
    limit 1;

    if v_valor is null then
      v_valor := round(coalesce(v_cliente.custo_total, 0) / v_quantidade_efetiva, 2);
    end if;
  end if;

  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor de parcela válido';
  end if;

  if p_primeiro_vencimento is not null then
    v_anchor_data := p_primeiro_vencimento;
    -- A âncora é a primeira parcela ajustável (inclui lacunas ainda não geradas).
    select min(serie.numero) into v_anchor_numero
    from generate_series(1, v_quantidade_efetiva) as serie(numero)
    left join public.boletos b
      on b.cliente_id = p_cliente_id and b.numero_parcela = serie.numero
    where b.id is null or b.status not in ('pago', 'pendente_confirmacao');
    if v_anchor_numero is null then
      raise exception 'Não há parcelas em aberto para reagendar';
    end if;
  else
    select data_vencimento, numero_parcela
      into v_anchor_data, v_anchor_numero
    from public.boletos
    where cliente_id = p_cliente_id
      and data_vencimento is not null
    order by numero_parcela
    limit 1;
  end if;

  if not v_tem_existentes and v_anchor_data is null then
    raise exception 'Informe o primeiro vencimento para gerar o financeiro';
  end if;

  if p_recalcular_abertas
     and v_anchor_data is null
     and exists(
       select 1 from public.boletos
       where cliente_id = p_cliente_id
         and status not in ('pago', 'pendente_confirmacao')
         and data_vencimento is null
     ) then
    raise exception 'Informe o primeiro vencimento para corrigir o cronograma das parcelas em aberto';
  end if;

  delete from public.boletos
   where cliente_id = p_cliente_id
     and numero_parcela > v_quantidade_efetiva
     and status not in ('pago', 'pendente_confirmacao');

  for v_numero in 1..v_quantidade_efetiva loop
    if v_anchor_data is not null then
      -- Dia original preservado em cada mês; fevereiro é limitado a 28/29.
      v_mes := (date_trunc('month', v_anchor_data::timestamp)
          + make_interval(months => v_numero - v_anchor_numero))::date;
      v_vencimento := make_date(
        extract(year from v_mes)::integer,
        extract(month from v_mes)::integer,
        least(extract(day from v_anchor_data)::integer,
          extract(day from ((v_mes + interval '1 month')::date - 1))::integer)
      );
    else
      v_vencimento := null;
    end if;

    select *
      into v_parcela
    from public.boletos
    where cliente_id = p_cliente_id
      and numero_parcela = v_numero;

    if found then
      if v_parcela.status in ('pago', 'pendente_confirmacao') then
        update public.boletos
           set total_parcelas = v_quantidade_efetiva
         where id = v_parcela.id;
      else
        update public.boletos
           set total_parcelas = v_quantidade_efetiva,
               valor = v_valor,
               data_vencimento = case
                 when p_recalcular_abertas and v_vencimento is not null then v_vencimento
                 else data_vencimento
               end
         where id = v_parcela.id;
      end if;
    else
      if v_vencimento is null then
        raise exception 'Informe o primeiro vencimento para completar o cronograma financeiro';
      end if;
      insert into public.boletos (
        cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status
      ) values (
        p_cliente_id, v_numero, v_quantidade_efetiva, v_valor, v_vencimento, 'nao_pago'
      );
    end if;
  end loop;

  -- A confirmação da data integra a transação: falha implica rollback.
  if p_primeiro_vencimento is not null then
    select data_vencimento into v_primeiro_atualizado
      from public.boletos
      where cliente_id = p_cliente_id and numero_parcela = v_anchor_numero;
    if v_primeiro_atualizado is distinct from p_primeiro_vencimento then
      raise exception 'A nova data da primeira parcela em aberto não foi aplicada';
    end if;
  end if;

  update public.clientes
     set quantidade_parcelas = v_quantidade_efetiva
   where id = p_cliente_id;

  return query
    select b.*
    from public.boletos b
    where b.cliente_id = p_cliente_id
    order by b.numero_parcela;
end;
$$;

revoke all on function public.salvar_plano_financeiro_cliente_v2(uuid, integer, numeric, date, numeric, boolean, numeric, integer)
  from public, anon, authenticated;
grant execute on function public.salvar_plano_financeiro_cliente_v2(uuid, integer, numeric, date, numeric, boolean, numeric, integer)
  to service_role;
