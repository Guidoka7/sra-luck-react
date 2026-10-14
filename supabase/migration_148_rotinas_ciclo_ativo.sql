-- Funções existentes: usar apenas ciclo ativo nas cobranças e elegibilidade.
CREATE OR REPLACE FUNCTION public.agenda_confirmar_levantamento(p_cliente_id uuid, p_saldo_final numeric, p_formas text[], p_usuario text)
 RETURNS clientes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cliente public.clientes%rowtype;
  v_total numeric(12,2);
  v_saldo_calculado numeric(12,2);
  v_qtd integer;
  v_forma text;
begin
  select * into v_cliente
  from public.clientes
  where id = p_cliente_id
  for update;

  if not found then raise exception 'CLIENTE_NAO_ENCONTRADA'; end if;

  select
    count(*)::integer,
    coalesce(sum(valor),0)::numeric(12,2),
    coalesce(sum(valor) filter (where status <> 'pago'),0)::numeric(12,2)
  into v_qtd, v_total, v_saldo_calculado
  from public.boletos_ativas
  where cliente_id = p_cliente_id;

  if v_qtd = 0 then raise exception 'FINANCEIRO_NAO_CRIADO'; end if;
  if not public.pode_agendar(p_cliente_id) then raise exception 'PERCENTUAL_MINIMO_NAO_ATINGIDO'; end if;
  if p_saldo_final is null or p_saldo_final < 0 then raise exception 'SALDO_FINAL_INVALIDO'; end if;
  if coalesce(array_length(p_formas,1),0) = 0 then raise exception 'FORMAS_QUITACAO_OBRIGATORIAS'; end if;

  foreach v_forma in array p_formas loop
    if v_forma not in ('cartao','pix','boleto_100','cheques') then
      raise exception 'FORMA_QUITACAO_INVALIDA';
    end if;
  end loop;

  update public.clientes
  set status_revisao_financeira = 'aprovada',
      financeiro_valor_total_calculado = v_total,
      financeiro_saldo_calculado = v_saldo_calculado,
      financeiro_saldo_restante = round(p_saldo_final,2),
      financeiro_formas_custeio = p_formas,
      financeiro_confirmado_em = now(),
      financeiro_levantamento_confirmado_por = p_usuario,
      observacao_revisao_financeira = null,
      updated_at = now()
  where id = p_cliente_id
  returning * into v_cliente;

  insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes)
  values (
    p_usuario,
    'confirmou_levantamento_financeiro',
    'clientes',
    p_cliente_id,
    jsonb_build_object(
      'valor_total_plano',v_total,
      'saldo_calculado',v_saldo_calculado,
      'saldo_final',round(p_saldo_final,2),
      'formas_quitacao',p_formas,
      'percentual_minimo',public.percentual_minimo_fluxo_agenda()
    )
  );

  return v_cliente;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.agenda_registrar_quitacao(p_agendamento_id uuid, p_recebido boolean, p_usuario text, p_idempotency_key text)
 RETURNS agendamentos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.agendamentos%rowtype;
  v_cliente public.clientes%rowtype;
  v_escolha public.solicitacoes_liberacao_financeira%rowtype;
  v_boleto public.boletos%rowtype;
  v_aberto numeric := 0;
  v_total_final numeric := 0;
  v_alocado numeric := 0;
  v_valor numeric := 0;
  v_juros numeric := 0;
  v_desconto numeric := 0;
  v_forma text;
  v_count integer := 0;
  v_index integer := 0;
begin
  select * into v
  from public.agendamentos
  where id = p_agendamento_id
    and status in ('confirmado','realizado')
  for update;

  if not found then raise exception 'AGENDAMENTO_NAO_ENCONTRADO'; end if;

  select * into v_cliente
  from public.clientes
  where id = v.cliente_id
  for update;

  select * into v_escolha
  from public.solicitacoes_liberacao_financeira
  where cliente_id = v.cliente_id
    and status in ('pendente','em_analise','aprovada')
  order by created_at desc
  limit 1;

  if p_recebido then
    if v.previsao_cirurgia_confirmada_em is null then raise exception 'PREVISAO_NAO_CONFIRMADA'; end if;
    if v_escolha.id is null then raise exception 'FORMA_QUITACAO_NAO_ESCOLHIDA'; end if;
    if v.quitacao_status = 'paga' then return v; end if;

    v_total_final := round(coalesce(v_cliente.financeiro_saldo_restante,0),2);
    if v_total_final < 0 then raise exception 'SALDO_FINAL_INVALIDO'; end if;

    select coalesce(sum(valor),0), count(*)
    into v_aberto, v_count
    from public.boletos_ativas
    where cliente_id = v.cliente_id
      and status <> 'pago';

    if v_count = 0 and v_total_final > 0 then raise exception 'PARCELAS_ABERTAS_NAO_ENCONTRADAS'; end if;

    v_forma := case v_escolha.forma_custeio::text
      when 'cartao' then 'cartao'
      when 'pix' then 'pix'
      when 'cheques' then 'cheque'
      when 'boleto_100' then 'boleto'
      else 'outro'
    end;

    for v_boleto in
      select *
      from public.boletos_ativas
      where cliente_id = v.cliente_id
        and status <> 'pago'
      order by numero_parcela
      for update
    loop
      v_index := v_index + 1;

      if v_index = v_count then
        v_valor := round(v_total_final - v_alocado,2);
      elsif v_aberto > 0 then
        v_valor := round(v_total_final * (v_boleto.valor / v_aberto),2);
      else
        v_valor := 0;
      end if;

      v_valor := greatest(0, v_valor);
      v_alocado := v_alocado + v_valor;

      if v_valor >= v_boleto.valor then
        v_juros := round(v_valor - v_boleto.valor,2);
        v_desconto := 0;
      else
        v_juros := 0;
        v_desconto := round(v_boleto.valor - v_valor,2);
      end if;

      insert into public.financeiro_recebimentos(
        boleto_id,cliente_id,valor_original,juros,multa,desconto,valor_recebido,data_pagamento,
        forma_pagamento,origem,status_validacao,observacao,
        idempotency_key,criado_por,validado_por,validado_em
      ) values (
        v_boleto.id,v.cliente_id,v_boleto.valor,v_juros,0,v_desconto,v_valor,
        (timezone('America/Sao_Paulo',now()))::date,
        v_forma,'manual','validado',
        'Quitação integral confirmada na Liberação Financeira. Valor final definido no levantamento.',
        p_idempotency_key||':'||v_boleto.id::text,p_usuario,p_usuario,now()
      )
      on conflict (idempotency_key) do nothing;

      update public.boletos_ativas
      set status = 'pago',
          data_pagamento = (timezone('America/Sao_Paulo',now()))::date,
          observacoes = coalesce(observacoes,'') ||
            case when coalesce(observacoes,'')='' then '' else E'\n' end ||
            'Quitação integral confirmada na Liberação Financeira. Valor final definido no levantamento.',
          updated_at = now()
      where id = v_boleto.id;
    end loop;

    if round(v_alocado,2) <> round(v_total_final,2) then
      raise exception 'DISTRIBUICAO_QUITACAO_INVALIDA';
    end if;

    update public.agendamentos
    set quitacao_status = 'paga',
        quitacao_em = now(),
        quitacao_metodo = v_escolha.forma_custeio::text,
        updated_at = now()
    where id = p_agendamento_id
    returning * into v;

    update public.clientes
    set custeio_confirmado_em = coalesce(custeio_confirmado_em,now()),
        status_financeiro = 'pago',
        updated_at = now()
    where id = v.cliente_id;

    perform public.agenda_tentar_liberar_cirurgia(p_agendamento_id,p_usuario);

    insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes)
    values (
      p_usuario,'confirmou_quitacao_saldo','agendamentos',p_agendamento_id,
      jsonb_build_object(
        'cliente_id',v.cliente_id,
        'valor_nominal_aberto',v_aberto,
        'valor_recebido',v_total_final,
        'ajuste_financeiro',round(v_total_final-v_aberto,2),
        'forma',v_escolha.forma_custeio,
        'parcelas_liquidadas',v_count
      )
    );
  else
    if v.quitacao_status = 'paga' then raise exception 'QUITACAO_JA_CONFIRMADA'; end if;

    update public.agendamentos
    set quitacao_status = 'nao_realizada',
        quitacao_em = now(),
        quitacao_metodo = coalesce(v_escolha.forma_custeio::text,quitacao_metodo),
        status = 'cancelado',
        agenda_cirurgica_liberada_em = null,
        updated_at = now()
    where id = p_agendamento_id
    returning * into v;

    update public.solicitacoes_liberacao_financeira
    set agendamento_id = null, updated_at = now()
    where agendamento_id = p_agendamento_id;

    insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes)
    values (
      p_usuario,'registrou_pagamento_nao_realizado','agendamentos',p_agendamento_id,
      jsonb_build_object('cliente_id',v.cliente_id,'retorno','etapa_4','vaga_liberada',true)
    );
  end if;

  return v;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.carne_importar_parcelas(p_cliente_id uuid, p_chave text, p_documento jsonb, p_itens jsonb, p_usuario text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_existente public.carne_importacoes%rowtype;
  v_item jsonb;
  v_acao text;
  v_boleto public.boletos%rowtype;
  v_numero integer;
  v_total integer;
  v_total_cliente integer;
  v_vencimento date;
  v_centavos bigint;
  v_path text;
  v_prefixo text;
  v_ident text;
  v_banco text := nullif(trim(coalesce(p_documento->>'banco', '')), '');
  v_novo_id uuid;
  v_resultado jsonb := '[]'::jsonb;
  v_criadas integer := 0;
  v_anexadas integer := 0;
  v_substituidas integer := 0;
  v_ignoradas integer := 0;
  v_importacao_id uuid;
  v_sha text := lower(coalesce(p_documento->>'sha256', ''));
begin
  if p_chave is null or length(p_chave) < 16 then raise exception 'CHAVE_IDEMPOTENCIA_INVALIDA'; end if;
  if v_sha !~ '^[0-9a-f]{64}$' then raise exception 'ARQUIVO_HASH_INVALIDO'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'SEM_ITENS'; end if;
  if jsonb_array_length(p_itens) > 400 then raise exception 'ITENS_DEMAIS'; end if;

  -- Uma importação por cliente por vez.
  perform pg_advisory_xact_lock(hashtextextended('carne_importar:' || p_cliente_id::text, 0));

  if not exists (select 1 from public.clientes where id = p_cliente_id and arquivado_em is null) then
    raise exception 'CLIENTE_NAO_ENCONTRADA';
  end if;

  -- Idempotência: mesma chave → mesmo resultado, nada reaplicado.
  select * into v_existente from public.carne_importacoes where chave_idempotencia = p_chave;
  if found then
    if v_existente.cliente_id <> p_cliente_id or v_existente.arquivo_sha256 <> v_sha then
      raise exception 'CHAVE_IDEMPOTENCIA_CONFLITANTE';
    end if;
    return v_existente.resultado || jsonb_build_object('repetida', true);
  end if;

  if not coalesce((p_documento->>'permitirReimportacao')::boolean, false)
     and exists (select 1 from public.carne_importacoes where cliente_id = p_cliente_id and arquivo_sha256 = v_sha) then
    raise exception 'DOCUMENTO_JA_IMPORTADO';
  end if;

  v_prefixo := 'carnes/' || p_cliente_id::text || '/' || v_sha || '/';
  select max(total_parcelas) into v_total_cliente from public.boletos_ativas where cliente_id = p_cliente_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_acao := v_item->>'acao';
    v_path := v_item->>'arquivoPath';
    v_ident := nullif(regexp_replace(coalesce(v_item->>'identificador', ''), '\D', '', 'g'), '');
    if v_ident is not null and length(v_ident) not in (44, 47, 48) then raise exception 'IDENTIFICADOR_INVALIDO:%', v_item->>'item'; end if;

    if v_acao = 'ignorar' then
      v_ignoradas := v_ignoradas + 1;
      v_resultado := v_resultado || jsonb_build_object('item', v_item->>'item', 'acao', 'ignorar');
      continue;
    end if;

    if v_acao not in ('criar', 'anexar', 'substituir') then raise exception 'ACAO_INVALIDA:%', v_item->>'item'; end if;
    if v_path is null or left(v_path, length(v_prefixo)) <> v_prefixo or v_path ~ '\.\.' then
      raise exception 'ARQUIVO_INVALIDO:%', v_item->>'item';
    end if;

    if v_acao = 'criar' then
      if coalesce(v_item->>'numero', '') !~ '^\d{1,4}$' or coalesce(v_item->>'total', '') !~ '^\d{1,4}$' then raise exception 'PARCELA_INVALIDA:%', v_item->>'item'; end if;
      v_numero := (v_item->>'numero')::integer;
      v_total := (v_item->>'total')::integer;
      if v_numero < 1 or v_total < 1 or v_numero > v_total then raise exception 'PARCELA_INVALIDA:%', v_item->>'item'; end if;
      if v_total_cliente is not null and v_total <> v_total_cliente then raise exception 'TOTAL_CONFLITANTE:%', v_item->>'item'; end if;
      if coalesce(v_item->>'vencimento', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'VENCIMENTO_OBRIGATORIO:%', v_item->>'item'; end if;
      v_vencimento := (v_item->>'vencimento')::date;
      if coalesce(v_item->>'valorCentavos', '') !~ '^\d{1,10}$' then raise exception 'VALOR_OBRIGATORIO:%', v_item->>'item'; end if;
      v_centavos := (v_item->>'valorCentavos')::bigint;
      if v_centavos <= 0 then raise exception 'VALOR_OBRIGATORIO:%', v_item->>'item'; end if;
      if exists (select 1 from public.boletos_ativas where cliente_id = p_cliente_id and numero_parcela = v_numero) then
        raise exception 'PARCELA_JA_EXISTE:%', v_numero;
      end if;

      insert into public.boletos (cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status, boleto_url, identificador_externo, instituicao_financeira, origem_boleto)
      values (p_cliente_id, v_numero, v_total, round(v_centavos::numeric / 100, 2), v_vencimento, 'nao_pago', v_path, v_ident, v_banco, 'externo')
      returning id into v_novo_id;
      v_total_cliente := coalesce(v_total_cliente, v_total);
      v_criadas := v_criadas + 1;
      v_resultado := v_resultado || jsonb_build_object('item', v_item->>'item', 'acao', 'criar', 'boletoId', v_novo_id, 'numero', v_numero);
    else
      if coalesce(v_item->>'boletoId', '') !~ '^[0-9a-f-]{36}$' then raise exception 'PARCELA_INVALIDA:%', v_item->>'item'; end if;
      select * into v_boleto from public.boletos_ativas where id = (v_item->>'boletoId')::uuid and cliente_id = p_cliente_id for update;
      if not found then raise exception 'PARCELA_NAO_ENCONTRADA:%', v_item->>'item'; end if;

      if v_acao = 'anexar' then
        if v_boleto.boleto_url is not null then raise exception 'PARCELA_JA_TEM_BOLETO:%', v_boleto.numero_parcela; end if;
        v_anexadas := v_anexadas + 1;
      else
        if v_boleto.boleto_url is null then raise exception 'PARCELA_SEM_BOLETO:%', v_boleto.numero_parcela; end if;
        if v_boleto.status in ('pago', 'pendente_confirmacao') then raise exception 'PARCELA_PAGA_OU_EM_CONFERENCIA:%', v_boleto.numero_parcela; end if;
        v_substituidas := v_substituidas + 1;
      end if;

      -- Só o documento do boleto muda: valor, vencimento, status e origem ficam como estão.
      update public.boletos_ativas
      set boleto_url = v_path,
          identificador_externo = coalesce(v_ident, case when v_acao = 'anexar' then identificador_externo end),
          instituicao_financeira = coalesce(instituicao_financeira, v_banco),
          updated_at = now()
      where id = v_boleto.id;
      v_resultado := v_resultado || jsonb_build_object('item', v_item->>'item', 'acao', v_acao, 'boletoId', v_boleto.id, 'numero', v_boleto.numero_parcela);
    end if;
  end loop;

  insert into public.carne_importacoes (
    cliente_id, chave_idempotencia, arquivo_sha256, arquivo_nome, arquivo_tipo, arquivo_tamanho, paginas,
    tipo_documento, parser, layout_fingerprint, banco, confianca_documento, nivel_confianca, alertas, metricas,
    itens, resultado, cpf_divergente_confirmado, criado_por
  ) values (
    p_cliente_id, p_chave, v_sha, left(p_documento->>'nome', 200), p_documento->>'tipo',
    nullif(p_documento->>'tamanho', '')::bigint, nullif(p_documento->>'paginas', '')::integer,
    p_documento->>'tipoDocumento', left(p_documento->>'parser', 60), left(p_documento->>'fingerprint', 60), v_banco,
    nullif(p_documento->>'confianca', '')::numeric, p_documento->>'nivel',
    coalesce(array(select jsonb_array_elements_text(coalesce(p_documento->'alertas', '[]'::jsonb))), '{}'),
    coalesce(p_documento->'metricas', '{}'::jsonb),
    -- Itens sem identificador (a linha digitável fica só na parcela).
    (select coalesce(jsonb_agg(i - 'identificador'), '[]'::jsonb) from jsonb_array_elements(p_itens) i),
    '{}'::jsonb,
    coalesce((p_documento->>'cpfDivergenteConfirmado')::boolean, false),
    p_usuario
  ) returning id into v_importacao_id;

  v_resultado := jsonb_build_object(
    'importacaoId', v_importacao_id,
    'criadas', v_criadas, 'anexadas', v_anexadas, 'substituidas', v_substituidas, 'ignoradas', v_ignoradas,
    'itens', v_resultado
  );
  update public.carne_importacoes set resultado = v_resultado where id = v_importacao_id;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, 'importou_carne_leitor', 'clientes', p_cliente_id, jsonb_build_object(
    'importacaoId', v_importacao_id, 'tipo', p_documento->>'tipo', 'paginas', p_documento->'paginas',
    'criadas', v_criadas, 'anexadas', v_anexadas, 'substituidas', v_substituidas, 'ignoradas', v_ignoradas,
    'cpfDivergenteConfirmado', coalesce((p_documento->>'cpfDivergenteConfirmado')::boolean, false)
  ));

  return v_resultado;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.clube_avaliar_indicacao(p_indicacao_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_ind public.indicacoes_clientes%rowtype;
  v_pontos integer;
  v_creditou boolean;
begin
  select * into v_ind from public.indicacoes_clientes where id = p_indicacao_id for update;
  if not found or v_ind.status <> 'venda' or v_ind.indicado_cliente_id is null or v_ind.pontos_creditados > 0 then
    return false;
  end if;

  if not exists (
    select 1 from public.boletos_ativas
    where cliente_id = v_ind.indicado_cliente_id and numero_parcela = 1 and status = 'pago'
  ) then
    return false;
  end if;

  select pontos_indicacao_venda into v_pontos from public.clube_config where id = 1;
  v_creditou := public.clube_creditar_pontos(
    v_ind.indicador_cliente_id, 'indicacao', coalesce(v_pontos, 0), 'indicacao_venda', v_ind.id::text,
    jsonb_build_object('indicacao_id', v_ind.id, 'nome_indicado', v_ind.nome_indicado)
  );
  if not v_creditou then
    return false;
  end if;

  update public.indicacoes_clientes
  set pontos_creditados = v_pontos, pontos_creditados_em = now()
  where id = v_ind.id;

  perform public.notificar_cliente(v_ind.indicador_cliente_id, 'clube_indicacao_fechou',
    jsonb_build_object('indicada', coalesce(split_part(btrim(v_ind.nome_indicado), ' ', 1), 'Sua indicada'), 'pontos', coalesce(v_pontos, 0)::text),
    v_ind.id, 'indicacao:' || v_ind.id::text);

  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.clube_notificar_boleto_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pontos_em_dia integer;
  v_ind record;
  v_total integer;
  v_pagas integer;
  v_abertas integer;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'pendente_confirmacao' then
    perform public.notificar_cliente(new.cliente_id, 'comprovante_recebido',
      jsonb_build_object('parcela', new.numero_parcela::text, 'total', coalesce(new.total_parcelas::text, '—')), new.id, null);
  elsif new.status = 'pago' then
    perform public.notificar_cliente(new.cliente_id, 'pagamento_confirmado',
      jsonb_build_object('parcela', new.numero_parcela::text, 'total', coalesce(new.total_parcelas::text, '—')), new.id, 'boleto:' || new.id::text);

    select coalesce(c.quantidade_parcelas, new.total_parcelas) into v_total from public.clientes c where c.id = new.cliente_id;
    select count(*) filter (where b.status = 'pago'), count(*) filter (where b.status <> 'pago')
      into v_pagas, v_abertas
      from public.boletos_ativas b where b.cliente_id = new.cliente_id;
    if v_total is not null and v_total > 0 and v_abertas = 0 and v_pagas >= v_total then
      perform public.notificar_cliente(new.cliente_id, 'plano_quitado', jsonb_build_object('total', v_total::text), new.id, 'plano');
    end if;

    if new.numero_parcela = 1 then
      perform public.clube_conceder_bonus_primeira_parcela(new.cliente_id, new.id);

      for v_ind in
        select id from public.indicacoes_clientes
        where indicado_cliente_id = new.cliente_id and status = 'venda' and pontos_creditados = 0
      loop
        perform public.clube_avaliar_indicacao(v_ind.id);
      end loop;
    end if;

    if new.data_vencimento is not null
       and coalesce(new.data_pagamento, (now() at time zone 'America/Sao_Paulo')::date) <= new.data_vencimento then
      select pontos_parcela_em_dia into v_pontos_em_dia from public.clube_config where id = 1;
      if public.clube_creditar_pontos(
        new.cliente_id, 'bonus', coalesce(v_pontos_em_dia, 0), 'parcela_em_dia', new.id::text,
        jsonb_build_object('numero_parcela', new.numero_parcela)
      ) then
        perform public.notificar_cliente(new.cliente_id, 'clube_pontos_parcela_em_dia',
          jsonb_build_object('parcela', new.numero_parcela::text, 'pontos', coalesce(v_pontos_em_dia, 0)::text), new.id, 'pontos_em_dia:' || new.id::text);
      end if;
    end if;
  elsif new.status = 'rejeitado' then
    perform public.notificar_cliente(new.cliente_id, 'comprovante_rejeitado',
      jsonb_build_object('parcela', new.numero_parcela::text, 'total', coalesce(new.total_parcelas::text, '—'), 'motivo', public.notificacao_motivo(new.observacoes)), new.id, null);
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.conta_azul_importar_financeiro(p_cliente_id uuid, p_ca_pessoa_id text, p_parcelas jsonb, p_usuario text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_total integer;
  v_pagas integer := 0;
  v_item jsonb;
  v_ordem bigint;
  v_boleto_id uuid;
  v_valor numeric(12,2);
  v_venc date;
  v_pago boolean;
  v_data_pag date;
  v_juros numeric(12,2);
  v_multa numeric(12,2);
  v_desconto numeric(12,2);
  v_forma text;
begin
  perform 1 from public.clientes where id = p_cliente_id for update;
  if not found then raise exception 'Cliente nao encontrada'; end if;
  perform 1 from public.cliente_vinculos_externos where provedor = 'conta_azul' and cliente_id = p_cliente_id and id_externo = p_ca_pessoa_id and estado = 'vinculado';
  if not found then raise exception 'Cliente sem vinculo confirmado com a pessoa da Conta Azul'; end if;
  -- Nunca duplica: só monta o financeiro de quem ainda não tem nenhuma parcela.
  perform 1 from public.boletos_ativas where cliente_id = p_cliente_id limit 1;
  if found then raise exception 'Cliente ja possui financeiro'; end if;

  if jsonb_typeof(p_parcelas) <> 'array' then raise exception 'Parcelas invalidas'; end if;
  v_total := jsonb_array_length(p_parcelas);
  if v_total < 1 or v_total > 240 then raise exception 'Quantidade de parcelas invalida'; end if;

  for v_item, v_ordem in
    select e, row_number() over (order by (e->>'vencimento')::date, e->>'caParcelaId')
    from jsonb_array_elements(p_parcelas) as e
  loop
    v_valor := round((v_item->>'valor')::numeric, 2);
    v_venc := (v_item->>'vencimento')::date;
    v_pago := coalesce((v_item->>'pago')::boolean, false);
    if v_valor is null or v_valor <= 0 then raise exception 'Valor de parcela invalido'; end if;
    if v_venc is null then raise exception 'Vencimento obrigatorio'; end if;
    if nullif(btrim(v_item->>'caParcelaId'), '') is null then raise exception 'Parcela da Conta Azul sem identificador'; end if;

    insert into public.boletos (cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status)
    values (p_cliente_id, v_ordem, v_total, v_valor, v_venc, 'nao_pago')
    returning id into v_boleto_id;

    v_data_pag := null;
    if v_pago then
      v_data_pag := (v_item->>'dataPagamento')::date;
      v_juros := round(coalesce((v_item->>'juros')::numeric, 0), 2);
      v_multa := round(coalesce((v_item->>'multa')::numeric, 0), 2);
      v_desconto := round(coalesce((v_item->>'desconto')::numeric, 0), 2);
      v_forma := coalesce(nullif(v_item->>'forma', ''), 'outro');
      if v_data_pag is null then raise exception 'Parcela paga sem data de pagamento'; end if;
      if nullif(btrim(v_item->>'caBaixaId'), '') is null then raise exception 'Parcela paga sem baixa identificada'; end if;
      insert into public.financeiro_recebimentos (
        boleto_id, cliente_id, valor_original, juros, multa, desconto, valor_recebido,
        data_pagamento, forma_pagamento, origem, status_validacao, external_payment_id, external_reference,
        observacao, idempotency_key, criado_por, validado_por, validado_em
      ) values (
        v_boleto_id, p_cliente_id, v_valor, v_juros, v_multa, v_desconto, round(v_valor + v_juros + v_multa - v_desconto, 2),
        v_data_pag, v_forma, 'conta_azul', 'validado', v_item->>'caBaixaId', 'conta_azul:importacao',
        'Recebimento importado da Conta Azul.', 'conta_azul:baixa:' || (v_item->>'caBaixaId'), p_usuario, p_usuario, now()
      );
      update public.boletos_ativas set status = 'pago', data_pagamento = v_data_pag where id = v_boleto_id;
      v_pagas := v_pagas + 1;
    end if;

    insert into public.conta_azul_vinculos (
      boleto_id, cliente_id, marcador, estado, ca_contato_id, ca_evento_id, ca_parcela_id, ca_versao,
      sra_snapshot, ca_snapshot, ca_baixa_id, baixa_origem, ultima_sincronizacao_em,
      origem_vinculo, confirmado_por, confirmado_em, criado_por
    ) values (
      v_boleto_id, p_cliente_id, 'SLK-' || upper(substr(replace(v_boleto_id::text, '-', ''), 1, 16)), 'vinculado',
      p_ca_pessoa_id, nullif(v_item->>'caEventoId', ''), v_item->>'caParcelaId', nullif(v_item->>'caVersao', '')::integer,
      jsonb_build_object('valor', v_valor, 'vencimento', v_venc, 'status', case when v_pago then 'pago' else 'nao_pago' end, 'dataPagamento', v_data_pag),
      coalesce(v_item->'ca', '{}'::jsonb), case when v_pago then v_item->>'caBaixaId' end, case when v_pago then 'conta_azul' end, now(),
      'importado_da_conta_azul', p_usuario, now(), p_usuario
    );
  end loop;

  update public.clientes set quantidade_parcelas = v_total where id = p_cliente_id;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, 'importou_financeiro_conta_azul', 'clientes', p_cliente_id,
    jsonb_build_object('parcelas', v_total, 'pagas', v_pagas, 'ca_pessoa_id', p_ca_pessoa_id));

  return jsonb_build_object('parcelas', v_total, 'pagas', v_pagas);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.conta_azul_registrar_baixa(p_boleto_id uuid, p_data_pagamento date, p_juros numeric, p_multa numeric, p_desconto numeric, p_forma_pagamento text, p_ca_baixa_id text, p_ca_evento_id text, p_usuario text, p_idempotency_key text)
 RETURNS financeiro_recebimentos
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_boleto public.boletos%rowtype;
  v_recebimento public.financeiro_recebimentos%rowtype;
  v_juros numeric(12,2) := round(coalesce(p_juros, 0), 2);
  v_multa numeric(12,2) := round(coalesce(p_multa, 0), 2);
  v_desconto numeric(12,2) := round(coalesce(p_desconto, 0), 2);
  v_total numeric(12,2);
begin
  if p_data_pagamento is null then raise exception 'Data do pagamento obrigatoria'; end if;
  if nullif(btrim(p_ca_baixa_id), '') is null then raise exception 'Baixa da Conta Azul sem identificador'; end if;
  if p_forma_pagamento not in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao', 'cheque', 'outro') then
    raise exception 'Forma de pagamento invalida';
  end if;
  if v_juros < 0 or v_multa < 0 or v_desconto < 0 then raise exception 'Composicao financeira invalida'; end if;

  select * into v_boleto from public.boletos_ativas where id = p_boleto_id for update;
  if not found then raise exception 'Parcela nao encontrada'; end if;

  -- Depois da trava: repetição (fila, leitura dupla de /alteracoes) devolve o mesmo lançamento.
  select * into v_recebimento from public.financeiro_recebimentos where idempotency_key = p_idempotency_key;
  if found then return v_recebimento; end if;

  -- A Conta Azul é a fonte da confirmação: fecha parcela em aberto, em conferência (comprovante
  -- enviado pela cliente, que é preservado no recebimento e na parcela) ou com comprovante rejeitado.
  if v_boleto.status::text not in ('nao_pago', 'pendente_confirmacao', 'rejeitado') then raise exception 'Parcela nao esta em aberto'; end if;

  v_total := round(v_boleto.valor + v_juros + v_multa - v_desconto, 2);
  if v_total < 0 then raise exception 'Desconto superior ao valor devido'; end if;

  insert into public.financeiro_recebimentos (
    boleto_id, cliente_id, valor_original, juros, multa, desconto, valor_recebido,
    data_pagamento, forma_pagamento, origem, status_validacao, comprovante_url,
    external_payment_id, external_reference, observacao, idempotency_key, criado_por, validado_por, validado_em
  ) values (
    v_boleto.id, v_boleto.cliente_id, v_boleto.valor, v_juros, v_multa, v_desconto, v_total,
    p_data_pagamento, p_forma_pagamento, 'conta_azul', 'validado', v_boleto.comprovante_url,
    p_ca_baixa_id, 'conta_azul:evento:' || coalesce(nullif(btrim(p_ca_evento_id), ''), '?'), 'Pagamento confirmado na Conta Azul.', p_idempotency_key, p_usuario, p_usuario, now()
  ) returning * into v_recebimento;

  update public.boletos_ativas set status = 'pago', data_pagamento = p_data_pagamento where id = v_boleto.id;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, 'baixa_vinda_da_conta_azul', 'boletos', v_boleto.id,
    jsonb_build_object('recebimento_id', v_recebimento.id, 'cliente_id', v_boleto.cliente_id, 'ca_baixa_id', p_ca_baixa_id, 'ca_evento_id', p_ca_evento_id,
      'status_anterior', v_boleto.status::text,
      'valor_original', v_boleto.valor, 'juros', v_juros, 'multa', v_multa, 'desconto', v_desconto,
      'valor_recebido', v_total, 'forma_pagamento', p_forma_pagamento));

  return v_recebimento;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.financeiro_baixar_boleto(p_boleto_id uuid, p_data_pagamento date, p_juros numeric, p_multa numeric, p_desconto numeric, p_forma_pagamento text, p_instituicao_conta text, p_observacao text, p_usuario text, p_idempotency_key text)
 RETURNS financeiro_recebimentos
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_boleto public.boletos%rowtype;
  v_recebimento public.financeiro_recebimentos%rowtype;
  v_juros numeric(12,2) := round(coalesce(p_juros, 0), 2);
  v_multa numeric(12,2) := round(coalesce(p_multa, 0), 2);
  v_desconto numeric(12,2) := round(coalesce(p_desconto, 0), 2);
  v_total numeric(12,2);
begin
  if p_data_pagamento is null then raise exception 'Data do pagamento obrigatoria'; end if;
  if p_forma_pagamento not in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao', 'cheque', 'outro') then
    raise exception 'Forma de pagamento invalida';
  end if;
  if v_juros < 0 or v_multa < 0 or v_desconto < 0 then raise exception 'Composicao financeira invalida'; end if;

  select * into v_boleto from public.boletos_ativas where id = p_boleto_id for update;
  if not found then raise exception 'Parcela nao encontrada'; end if;

  -- A consulta da chave ocorre depois do lock para que retries concorrentes
  -- retornem o mesmo lançamento, em vez de disputarem o INSERT único.
  select * into v_recebimento
  from public.financeiro_recebimentos
  where idempotency_key = p_idempotency_key;
  if found then return v_recebimento; end if;

  if v_boleto.status = 'pago' then raise exception 'Parcela ja liquidada'; end if;

  v_total := round(v_boleto.valor + v_juros + v_multa - v_desconto, 2);
  if v_total < 0 then raise exception 'Desconto superior ao valor devido'; end if;

  insert into public.financeiro_recebimentos (
    boleto_id, cliente_id, valor_original, juros, multa, desconto, valor_recebido,
    data_pagamento, forma_pagamento, instituicao_conta, origem, status_validacao,
    comprovante_url, observacao, idempotency_key, criado_por, validado_por, validado_em
  ) values (
    v_boleto.id, v_boleto.cliente_id, v_boleto.valor, v_juros, v_multa, v_desconto, v_total,
    p_data_pagamento, p_forma_pagamento, nullif(btrim(p_instituicao_conta), ''), 'manual', 'validado',
    v_boleto.comprovante_url, nullif(btrim(p_observacao), ''), p_idempotency_key, p_usuario, p_usuario, now()
  ) returning * into v_recebimento;

  update public.boletos_ativas
  set status = 'pago', data_pagamento = p_data_pagamento,
      observacoes = coalesce(nullif(btrim(p_observacao), ''), observacoes)
  where id = v_boleto.id;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, 'baixou_parcela_manual', 'boletos', v_boleto.id,
    jsonb_build_object('recebimento_id', v_recebimento.id, 'cliente_id', v_boleto.cliente_id,
      'valor_original', v_boleto.valor, 'juros', v_juros, 'multa', v_multa,
      'desconto', v_desconto, 'valor_recebido', v_total, 'forma_pagamento', p_forma_pagamento));

  return v_recebimento;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.financeiro_validar_comprovante(p_boleto_id uuid, p_acao text, p_observacao text, p_usuario text, p_idempotency_key text)
 RETURNS financeiro_recebimentos
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_boleto public.boletos%rowtype;
  v_recebimento public.financeiro_recebimentos%rowtype;
begin
  if p_acao not in ('confirmar', 'rejeitar') then raise exception 'Acao de validacao invalida'; end if;
  if p_acao = 'rejeitar' and nullif(btrim(p_observacao), '') is null then
    raise exception 'Motivo da rejeicao obrigatorio';
  end if;

  select * into v_boleto from public.boletos_ativas where id = p_boleto_id for update;
  if not found then raise exception 'Parcela nao encontrada'; end if;

  select * into v_recebimento
  from public.financeiro_recebimentos
  where idempotency_key = p_idempotency_key;
  if found then return v_recebimento; end if;

  if v_boleto.status <> 'pendente_confirmacao' then raise exception 'Comprovante nao esta pendente de validacao'; end if;

  if p_acao = 'confirmar' then
    insert into public.financeiro_recebimentos (
      boleto_id, cliente_id, valor_original, valor_recebido, data_pagamento,
      forma_pagamento, origem, status_validacao, comprovante_url, observacao,
      idempotency_key, criado_por, validado_por, validado_em
    ) values (
      v_boleto.id, v_boleto.cliente_id, v_boleto.valor, v_boleto.valor, current_date,
      'comprovante', 'comprovante', 'validado', v_boleto.comprovante_url, nullif(btrim(p_observacao), ''),
      p_idempotency_key, p_usuario, p_usuario, now()
    ) returning * into v_recebimento;

    update public.boletos_ativas
    set status = 'pago', data_pagamento = current_date,
        observacoes = coalesce(nullif(btrim(p_observacao), ''), observacoes)
    where id = v_boleto.id;
  else
    insert into public.financeiro_recebimentos (
      boleto_id, cliente_id, valor_original, valor_recebido, origem, status_validacao,
      comprovante_url, observacao, motivo_rejeicao, idempotency_key, criado_por, validado_por, validado_em
    ) values (
      v_boleto.id, v_boleto.cliente_id, v_boleto.valor, 0, 'comprovante', 'rejeitado',
      v_boleto.comprovante_url, p_observacao, p_observacao, p_idempotency_key, p_usuario, p_usuario, now()
    ) returning * into v_recebimento;

    update public.boletos_ativas
    set status = 'rejeitado', data_pagamento = null, observacoes = p_observacao
    where id = v_boleto.id;
  end if;

  insert into public.logs_alteracoes (usuario, acao, entidade, entidade_id, detalhes)
  values (p_usuario, case when p_acao = 'confirmar' then 'confirmou_comprovante' else 'rejeitou_comprovante' end,
    'boletos', v_boleto.id,
    jsonb_build_object('recebimento_id', v_recebimento.id, 'cliente_id', v_boleto.cliente_id,
      'parcela', v_boleto.numero_parcela, 'observacao', nullif(btrim(p_observacao), '')));

  return v_recebimento;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.gerar_boletos_cliente(p_cliente_id uuid, p_quantidade_parcelas integer, p_primeiro_vencimento date DEFAULT ((CURRENT_DATE + '30 days'::interval))::date)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_valor_contrato numeric(12,2);
  v_valor_parcela numeric(12,2);
  v_num int;
begin
  select valor_contrato into v_valor_contrato from clientes where id = p_cliente_id;
  if v_valor_contrato is null then
    raise exception 'Cliente não encontrada';
  end if;

  v_valor_parcela := round(v_valor_contrato / p_quantidade_parcelas, 2);

  update clientes set quantidade_parcelas = p_quantidade_parcelas where id = p_cliente_id;

  for v_num in 1..p_quantidade_parcelas loop
    insert into boletos (cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status)
    values (
      p_cliente_id,
      v_num,
      p_quantidade_parcelas,
      v_valor_parcela,
      (p_primeiro_vencimento + ((v_num - 1) * interval '30 days'))::date,
      'nao_pago'
    )
    on conflict (cliente_id, numero_parcela) where not arquivada do nothing;
  end loop;

  return query select * from public.boletos_ativas where cliente_id = p_cliente_id order by numero_parcela;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.gerar_boletos_cliente(p_cliente_id uuid, p_quantidade_parcelas integer, p_taxa_percentual numeric DEFAULT NULL::numeric, p_primeiro_vencimento date DEFAULT ((CURRENT_DATE + '30 days'::interval))::date)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_custo_total numeric(12,2);
  v_valor_parcela numeric(12,2);
  v_num int;
begin
  if p_taxa_percentual is not null then
    update clientes set taxa_administrativa_percentual = p_taxa_percentual where id = p_cliente_id;
  end if;

  select custo_total into v_custo_total from clientes where id = p_cliente_id;
  if v_custo_total is null then
    raise exception 'Cliente não encontrada';
  end if;

  v_valor_parcela := round(v_custo_total / p_quantidade_parcelas, 2);

  update clientes set quantidade_parcelas = p_quantidade_parcelas where id = p_cliente_id;

  for v_num in 1..p_quantidade_parcelas loop
    insert into boletos (cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status)
    values (
      p_cliente_id,
      v_num,
      p_quantidade_parcelas,
      v_valor_parcela,
      (p_primeiro_vencimento + ((v_num - 1) * interval '1 month'))::date,
      'nao_pago'
    )
    on conflict (cliente_id, numero_parcela) where not arquivada do nothing;
  end loop;

  return query select * from public.boletos_ativas where cliente_id = p_cliente_id order by numero_parcela;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_central_snapshot(p_hoje date, p_limite integer DEFAULT 20, p_estagio text DEFAULT NULL::text, p_apos_nome text DEFAULT NULL::text, p_apos_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH base AS MATERIALIZED (
    SELECT c.id, c.nome_completo, a.id AS agendamento_id,
      CASE
        WHEN a.processo_concluido_em IS NOT NULL THEN NULL
        WHEN a.data_cirurgia IS NOT NULL THEN 'surgeryConfirmed'
        WHEN a.data_termos IS NOT NULL AND a.data_termos <= p_hoje THEN 'financialRelease'
        WHEN a.data_termos IS NOT NULL THEN 'termsConfirmed'
        WHEN c.liberacao_financeira_solicitada_em IS NOT NULL THEN 'financialReview'
        ELSE 'preEligibility'
      END AS estagio
    FROM public.clientes c
    LEFT JOIN LATERAL (
      SELECT a.id,a.data_cirurgia,a.processo_concluido_em,d.data AS data_termos
      FROM public.agendamentos a LEFT JOIN public.datas d ON d.id=a.data_id
      WHERE a.cliente_id=c.id AND a.status IN ('confirmado','realizado')
      ORDER BY a.created_at DESC LIMIT 1
    ) a ON true
    WHERE c.ativo=true
  ),
  totais AS (
    SELECT coalesce(jsonb_object_agg(estagio,total),'{}'::jsonb) AS por_estagio
    FROM (SELECT estagio,count(*) AS total FROM base
      WHERE estagio IS NOT NULL GROUP BY estagio) t
  ),
  ranqueados AS (
    SELECT b.*,row_number() OVER (PARTITION BY b.estagio ORDER BY b.nome_completo,b.id) AS posicao
    FROM base b
    WHERE b.estagio IS NOT NULL
      AND (p_estagio IS NULL OR b.estagio=p_estagio)
      AND (p_apos_nome IS NULL OR (b.nome_completo,b.id)>(p_apos_nome,p_apos_id))
  ),
  pagina AS MATERIALIZED (
    SELECT * FROM ranqueados WHERE posicao<=greatest(1,least(coalesce(p_limite,20),50))
  ),
  cursores AS (
    SELECT coalesce(jsonb_object_agg(estagio,jsonb_build_object('nome',nome_completo,'id',id)),'{}'::jsonb) AS por_estagio
    FROM (SELECT DISTINCT ON (estagio) estagio,nome_completo,id
      FROM pagina ORDER BY estagio,nome_completo DESC,id DESC) finais
  ),
  cartoes AS (
    SELECT p.estagio,p.nome_completo,p.id,
      jsonb_build_object('cliente',to_jsonb(c),'agendamento',to_jsonb(a),
        'parcelas',jsonb_build_object('total',b.total,'pagas',b.pagas,'proxima',b.proxima),
        'solicitacao',to_jsonb(s)) AS dados
    FROM pagina p
    JOIN LATERAL (
      SELECT id,nome_completo,cpf,data_nascimento,procedimento,valor_contrato,
        quantidade_parcelas,status_revisao_financeira,financeiro_confirmado_em,
        data_atingiu_percentual,liberacao_financeira_solicitada_em,
        custeio_confirmado_em,status_cirurgia,ativo,acesso_app_liberado,
        acesso_app_liberado_em FROM public.clientes WHERE id=p.id
    ) c ON true
    LEFT JOIN LATERAL (
      SELECT a.id,a.cliente_id,a.status,a.horario_termos,a.termos_assinados_em,
        a.termos_responsavel,a.comparecimento_status,a.comparecimento_em,
        a.quitacao_status,a.quitacao_em,a.previsao_cirurgia,
        a.previsao_cirurgia_confirmada_em,a.agenda_cirurgica_liberada_em,
        a.agenda_cirurgica_liberada_manualmente,a.agenda_cirurgica_prazo_ajuste_dias,
        a.data_cirurgia,a.horario_cirurgia,a.cirurgia_escolhida_em,
        a.valor_contrato,a.pagamento_cirurgia_confirmado_em,
        a.processo_concluido_em,a.created_at,d.data AS data_termos
      FROM public.agendamentos a LEFT JOIN public.datas d ON d.id=a.data_id
      WHERE a.id=p.agendamento_id
    ) a ON true
    LEFT JOIN LATERAL (
      SELECT count(*) AS total,count(*) FILTER (WHERE status='pago') AS pagas,
        min(data_vencimento) FILTER (WHERE status<>'pago') AS proxima
      FROM public.boletos_ativas WHERE cliente_id=p.id
    ) b ON true
    LEFT JOIN LATERAL (
      SELECT status,forma_custeio,saldo_restante
      FROM public.solicitacoes_liberacao_financeira
      WHERE cliente_id=p.id ORDER BY created_at DESC LIMIT 1
    ) s ON true
  ),
  filas AS (
    SELECT coalesce(jsonb_object_agg(estagio,itens),'{}'::jsonb) AS por_estagio
    FROM (SELECT estagio,jsonb_agg(dados ORDER BY nome_completo,id) AS itens
      FROM cartoes GROUP BY estagio) f
  )
  SELECT jsonb_build_object('filas',filas.por_estagio,'totais',totais.por_estagio,
    'cursores',cursores.por_estagio)
  FROM filas,totais,cursores;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_clientes_pagina(p_limite integer, p_cursor_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid, p_busca text DEFAULT NULL::text, p_funil text DEFAULT 'cadastradas'::text, p_status text DEFAULT NULL::text, p_periodo_inicio timestamp with time zone DEFAULT NULL::timestamp with time zone, p_banco text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_cursor_name text DEFAULT NULL::text)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH pagina AS MATERIALIZED (
    SELECT c.id,c.nome_completo,c.cpf,c.data_nascimento,c.telefone,c.email,
      c.procedimento,c.medico,c.hospital,c.consultora,c.valor_contrato,
      c.taxa_administrativa_percentual,c.status_cirurgia,c.status_financeiro,
      c.observacoes_internas,c.quantidade_parcelas,c.status_revisao_financeira,
      c.data_atingiu_percentual,c.observacao_revisao_financeira,
      c.financeiro_saldo_restante,c.financeiro_taxa_cartao,c.financeiro_total_com_taxa,
      c.financeiro_formas_custeio,c.financeiro_confirmado_em,c.custeio_confirmado_em,
      c.ativo,c.status_contrato,c.suspenso_desde,c.suspenso_ate,c.suspensao_motivo,
      c.vendedora_id,c.acesso_app_liberado,c.acesso_app_liberado_em,c.inicio_plano,
      c.forma_pagamento_plano,c.instituicao_pagamento,c.dia_cobranca,c.status_plano,
      c.valor_total_plano,c.valor_parcela_plano,c.created_at,c.updated_at
    FROM public.clientes c
    WHERE c.ativo = true
      AND (p_cursor_id IS NULL OR
        (p_sort = 'recent' AND (c.created_at,c.id) < (p_cursor_created,p_cursor_id)) OR
        (p_sort = 'old' AND (c.created_at,c.id) > (p_cursor_created,p_cursor_id)) OR
        (p_sort = 'az' AND (lower(coalesce(c.nome_completo,'')),c.id) > (p_cursor_name,p_cursor_id)) OR
        (p_sort = 'za' AND (lower(coalesce(c.nome_completo,'')),c.id) < (p_cursor_name,p_cursor_id)))
      AND (p_periodo_inicio IS NULL OR c.created_at >= p_periodo_inicio)
      AND (p_status IS NULL OR coalesce(c.status_contrato::text,'ativo') = p_status)
      AND (
        p_funil = 'canceladas' AND c.status_contrato = 'cancelado'
        OR p_funil = 'aguardando' AND c.status_contrato IS DISTINCT FROM 'cancelado'
          AND NOT EXISTS (SELECT 1 FROM public.boletos_ativas b WHERE b.cliente_id=c.id)
        OR p_funil = 'cadastradas' AND c.status_contrato IS DISTINCT FROM 'cancelado'
          AND EXISTS (SELECT 1 FROM public.boletos_ativas b WHERE b.cliente_id=c.id)
      )
      AND (p_busca IS NULL OR c.nome_completo ILIKE '%'||p_busca||'%'
        OR c.cpf ILIKE '%'||p_busca||'%' OR c.telefone ILIKE '%'||p_busca||'%'
        OR c.consultora ILIKE '%'||p_busca||'%'
        OR EXISTS (SELECT 1 FROM public.novas_vendas v WHERE v.cliente_id=c.id AND v.origem_venda ILIKE '%'||p_busca||'%')
        OR EXISTS (SELECT 1 FROM public.carnes n WHERE n.cliente_id=c.id AND n.instituicao_financeira ILIKE '%'||p_busca||'%'))
      AND (p_banco IS NULL OR (
        SELECT n.instituicao_financeira FROM public.carnes n
        WHERE n.cliente_id=c.id AND n.instituicao_financeira IS NOT NULL
        ORDER BY n.data_geracao DESC LIMIT 1
      ) = p_banco)
    ORDER BY
      CASE WHEN p_sort='recent' THEN c.created_at END DESC,
      CASE WHEN p_sort='old' THEN c.created_at END ASC,
      CASE WHEN p_sort='az' THEN lower(coalesce(c.nome_completo,'')) END ASC,
      CASE WHEN p_sort='za' THEN lower(coalesce(c.nome_completo,'')) END DESC,
      CASE WHEN p_sort IN ('recent','za') THEN c.id END DESC,
      CASE WHEN p_sort IN ('old','az') THEN c.id END ASC
    LIMIT LEAST(GREATEST(p_limite,1),50)+1
  )
  SELECT to_jsonb(c)
    || jsonb_build_object(
      'porcentagem_pagamento',CASE WHEN b.total>0 THEN round(b.pagos::numeric/b.total*100,1) ELSE NULL END,
      'parcelas_pagas',CASE WHEN b.total>0 THEN b.pagos ELSE NULL END,
      'parcelas_total',CASE WHEN b.total>0 THEN b.total ELSE NULL END,
      'termos_assinados_em',a.termos_assinados_em,
      'proximo_agendamento_data',CASE WHEN a.status='confirmado' THEN a.data ELSE NULL END,
      'proximo_agendamento_horario',CASE WHEN a.status='confirmado' THEN a.horario ELSE NULL END,
      'banco',n.instituicao_financeira,
      'origem_venda',v.origem_venda
    )
  FROM pagina c
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS total,count(*) FILTER (WHERE status='pago')::integer AS pagos
    FROM public.boletos_ativas WHERE cliente_id=c.id
  ) b ON true
  LEFT JOIN LATERAL (
    SELECT a.status::text AS status,d.data,a.termos_assinados_em,
      left(a.horario_termos::text,5) AS horario
    FROM public.agendamentos a LEFT JOIN public.datas d ON d.id=a.data_id
    WHERE a.cliente_id=c.id AND a.status IN ('confirmado','realizado')
    ORDER BY (a.status='realizado') DESC,a.created_at DESC LIMIT 1
  ) a ON true
  LEFT JOIN LATERAL (
    SELECT instituicao_financeira FROM public.carnes
    WHERE cliente_id=c.id AND instituicao_financeira IS NOT NULL
    ORDER BY data_geracao DESC LIMIT 1
  ) n ON true
  LEFT JOIN LATERAL (
    SELECT origem_venda FROM public.novas_vendas
    WHERE cliente_id=c.id AND origem_venda IS NOT NULL
    ORDER BY created_at DESC LIMIT 1
  ) v ON true
  ORDER BY
    CASE WHEN p_sort='recent' THEN c.created_at END DESC,
    CASE WHEN p_sort='old' THEN c.created_at END ASC,
    CASE WHEN p_sort='az' THEN lower(coalesce(c.nome_completo,'')) END ASC,
    CASE WHEN p_sort='za' THEN lower(coalesce(c.nome_completo,'')) END DESC,
    CASE WHEN p_sort IN ('recent','za') THEN c.id END DESC,
    CASE WHEN p_sort IN ('old','az') THEN c.id END ASC;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_clientes_pagina_recent(p_limite integer, p_cursor_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid, p_busca text DEFAULT NULL::text, p_funil text DEFAULT 'cadastradas'::text, p_status text DEFAULT NULL::text, p_periodo_inicio timestamp with time zone DEFAULT NULL::timestamp with time zone, p_banco text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_cursor_name text DEFAULT NULL::text)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH pagina AS MATERIALIZED (
    SELECT c.id,c.nome_completo,c.cpf,c.data_nascimento,c.telefone,c.email,
      c.procedimento,c.medico,c.hospital,c.consultora,c.valor_contrato,
      c.taxa_administrativa_percentual,c.status_cirurgia,c.status_financeiro,
      c.observacoes_internas,c.quantidade_parcelas,c.status_revisao_financeira,
      c.data_atingiu_percentual,c.observacao_revisao_financeira,
      c.financeiro_saldo_restante,c.financeiro_taxa_cartao,c.financeiro_total_com_taxa,
      c.financeiro_formas_custeio,c.financeiro_confirmado_em,c.custeio_confirmado_em,
      c.ativo,c.status_contrato,c.suspenso_desde,c.suspenso_ate,c.suspensao_motivo,
      c.vendedora_id,c.acesso_app_liberado,c.acesso_app_liberado_em,c.inicio_plano,
      c.forma_pagamento_plano,c.instituicao_pagamento,c.dia_cobranca,c.status_plano,
      c.valor_total_plano,c.valor_parcela_plano,c.created_at,c.updated_at
    FROM public.clientes c
    WHERE c.ativo = true
      AND (p_cursor_id IS NULL OR (c.created_at,c.id) < (p_cursor_created,p_cursor_id))
      AND (p_periodo_inicio IS NULL OR c.created_at >= p_periodo_inicio)
      AND (p_status IS NULL OR coalesce(c.status_contrato::text,'ativo') = p_status)
      AND (
        p_funil = 'canceladas' AND c.status_contrato = 'cancelado'
        OR p_funil = 'aguardando' AND c.status_contrato IS DISTINCT FROM 'cancelado'
          AND NOT EXISTS (SELECT 1 FROM public.boletos_ativas b WHERE b.cliente_id=c.id)
        OR p_funil = 'cadastradas' AND c.status_contrato IS DISTINCT FROM 'cancelado'
          AND EXISTS (SELECT 1 FROM public.boletos_ativas b WHERE b.cliente_id=c.id)
      )
      AND (p_busca IS NULL OR c.nome_completo ILIKE '%'||p_busca||'%'
        OR c.cpf ILIKE '%'||p_busca||'%' OR c.telefone ILIKE '%'||p_busca||'%'
        OR c.consultora ILIKE '%'||p_busca||'%'
        OR EXISTS (SELECT 1 FROM public.novas_vendas v WHERE v.cliente_id=c.id AND v.origem_venda ILIKE '%'||p_busca||'%')
        OR EXISTS (SELECT 1 FROM public.carnes n WHERE n.cliente_id=c.id AND n.instituicao_financeira ILIKE '%'||p_busca||'%'))
      AND (p_banco IS NULL OR (
        SELECT n.instituicao_financeira FROM public.carnes n
        WHERE n.cliente_id=c.id AND n.instituicao_financeira IS NOT NULL
        ORDER BY n.data_geracao DESC LIMIT 1
      ) = p_banco)
    ORDER BY c.created_at DESC,c.id DESC
    LIMIT LEAST(GREATEST(p_limite,1),50)+1
  )
  SELECT to_jsonb(c)
    || jsonb_build_object(
      'porcentagem_pagamento',CASE WHEN b.total>0 THEN round(b.pagos::numeric/b.total*100,1) ELSE NULL END,
      'parcelas_pagas',CASE WHEN b.total>0 THEN b.pagos ELSE NULL END,
      'parcelas_total',CASE WHEN b.total>0 THEN b.total ELSE NULL END,
      'termos_assinados_em',a.termos_assinados_em,
      'proximo_agendamento_data',CASE WHEN a.status='confirmado' THEN a.data ELSE NULL END,
      'proximo_agendamento_horario',CASE WHEN a.status='confirmado' THEN a.horario ELSE NULL END,
      'banco',n.instituicao_financeira,
      'origem_venda',v.origem_venda
    )
  FROM pagina c
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS total,count(*) FILTER (WHERE status='pago')::integer AS pagos
    FROM public.boletos_ativas WHERE cliente_id=c.id
  ) b ON true
  LEFT JOIN LATERAL (
    SELECT a.status::text AS status,d.data,a.termos_assinados_em,
      left(a.horario_termos::text,5) AS horario
    FROM public.agendamentos a LEFT JOIN public.datas d ON d.id=a.data_id
    WHERE a.cliente_id=c.id AND a.status IN ('confirmado','realizado')
    ORDER BY (a.status='realizado') DESC,a.created_at DESC LIMIT 1
  ) a ON true
  LEFT JOIN LATERAL (
    SELECT instituicao_financeira FROM public.carnes
    WHERE cliente_id=c.id AND instituicao_financeira IS NOT NULL
    ORDER BY data_geracao DESC LIMIT 1
  ) n ON true
  LEFT JOIN LATERAL (
    SELECT origem_venda FROM public.novas_vendas
    WHERE cliente_id=c.id AND origem_venda IS NOT NULL
    ORDER BY created_at DESC LIMIT 1
  ) v ON true
  ORDER BY c.created_at DESC,c.id DESC;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_clientes_totais()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'aguardando',count(*) FILTER (WHERE c.status_contrato IS DISTINCT FROM 'cancelado' AND b.cliente_id IS NULL),
    'cadastradas',count(*) FILTER (WHERE c.status_contrato IS DISTINCT FROM 'cancelado' AND b.cliente_id IS NOT NULL),
    'canceladas',count(*) FILTER (WHERE c.status_contrato='cancelado')
  ) FROM public.clientes c
  LEFT JOIN (SELECT DISTINCT cliente_id FROM public.boletos_ativas) b ON b.cliente_id=c.id
  WHERE c.ativo=true;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_dashboard_stats(p_hoje date, p_inicio date, p_fim date, p_semana_inicio date, p_semana_fim date, p_grafico_inicio date, p_grafico_fim date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH clientes_stats AS (
    SELECT count(*) FILTER (WHERE coalesce(status_contrato::text,'ativo')='ativo') AS ativas,
      count(*) FILTER (WHERE status_contrato::text='suspenso') AS suspensas,
      count(*) FILTER (WHERE status_contrato::text='negativado') AS negativadas,
      count(*) FILTER (WHERE status_contrato::text='cancelado') AS canceladas,
      count(*) FILTER (WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date=p_hoje) AS novas_hoje,
      count(*) FILTER (
        WHERE coalesce(ativo,true)
          AND status_contrato IS DISTINCT FROM 'cancelado'
          AND NOT EXISTS (SELECT 1 FROM public.boletos_ativas bx WHERE bx.cliente_id=clientes.id)
      ) AS aguardando_financeiro,
      coalesce(sum(valor_contrato) FILTER (WHERE coalesce(status_contrato::text,'ativo')='ativo'),0) AS valor_ativo
    FROM public.clientes
  ),
  boletos_stats AS (
    SELECT count(*) FILTER (WHERE NOT arquivada) AS total,
      count(*) FILTER (WHERE NOT arquivada AND status <> 'pago') AS abertos,
      count(*) FILTER (WHERE NOT arquivada AND status <> 'pago' AND NOT coalesce(suspensa,false) AND data_vencimento<p_hoje) AS vencidos,
      count(*) FILTER (WHERE status='pendente_confirmacao') AS conferencia,
      count(*) FILTER (WHERE NOT arquivada AND status <> 'pago' AND data_vencimento IS NULL) AS sem_vencimento,
      count(*) FILTER (WHERE status='pago' AND data_pagamento>=p_inicio AND data_pagamento<p_fim) AS pagos_mes,
      count(*) FILTER (WHERE status='pago' AND data_pagamento>=p_semana_inicio AND data_pagamento<p_semana_fim) AS pagos_semana,
      coalesce(sum(valor) FILTER (WHERE NOT arquivada AND status <> 'pago'),0) AS valor_aberto,
      coalesce(sum(valor) FILTER (WHERE NOT arquivada AND status <> 'pago' AND NOT coalesce(suspensa,false) AND data_vencimento<p_hoje),0) AS valor_vencido,
      coalesce(sum(valor) FILTER (WHERE status='pago' AND data_pagamento>=p_inicio AND data_pagamento<p_fim),0) AS valor_mes,
      coalesce(sum(valor) FILTER (WHERE status='pago' AND data_pagamento>=p_semana_inicio AND data_pagamento<p_semana_fim),0) AS valor_semana
    FROM public.boletos_todos
  ),
  inadimplentes AS (
    SELECT count(*) AS total FROM (
      SELECT cliente_id FROM public.boletos_ativas
      WHERE NOT arquivada AND status <> 'pago' AND NOT coalesce(suspensa,false) AND data_vencimento<p_hoje
      GROUP BY cliente_id
    ) inadimplentes_unicos
  ),
  prontos AS (
    SELECT count(*) AS total FROM public.clientes c
    WHERE NOT coalesce(c.acesso_app_liberado,false)
      AND c.nome_completo IS NOT NULL AND c.nome_completo <> ''
      AND regexp_replace(coalesce(c.cpf,''),'[^0-9]','','g') ~ '^[0-9]{11}$'
      AND c.data_nascimento IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.boletos_ativas b WHERE b.cliente_id=c.id)
  ),
  recentes AS (
    SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC),'[]'::jsonb) AS itens
    FROM (SELECT id,nome_completo,cpf,created_at,status_contrato
      FROM public.clientes ORDER BY created_at DESC LIMIT 6) c
  ),
  revisoes AS (
    SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC),'[]'::jsonb) AS itens
    FROM (SELECT p.id,p.nome_completo,p.valor_contrato,p.quantidade_parcelas,p.created_at,
      b.total AS parcelas_total,b.pagas AS parcelas_pagas
      FROM (SELECT id,nome_completo,valor_contrato,quantidade_parcelas,created_at
        FROM public.clientes WHERE status_revisao_financeira='pendente'
        ORDER BY created_at DESC LIMIT 8) p
      LEFT JOIN LATERAL (SELECT count(*) AS total,count(*) FILTER (WHERE status='pago') AS pagas
        FROM public.boletos_ativas WHERE cliente_id=p.id) b ON true) c
  ),
  comprovantes AS (
    SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.data_vencimento ASC NULLS LAST),'[]'::jsonb) AS itens
    FROM (SELECT b.id,b.cliente_id,b.numero_parcela,b.total_parcelas,b.valor,b.data_pagamento,b.data_vencimento,c.nome_completo
      FROM public.boletos_ativas b LEFT JOIN public.clientes c ON c.id=b.cliente_id
      WHERE b.status='pendente_confirmacao'
      ORDER BY b.data_vencimento ASC NULLS LAST LIMIT 8) b
  ),
  grafico AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object('mes',to_char(m.mes,'YYYY-MM'),
      'previsto',coalesce(prev.previsto,0),'recebido',coalesce(rec.valor,0),'vencido',coalesce(prev.vencido,0))
      ORDER BY m.mes),'[]'::jsonb) AS itens
    FROM generate_series(p_grafico_inicio::timestamp,(p_grafico_fim-interval '1 day')::timestamp,interval '1 month') m(mes)
    LEFT JOIN (SELECT date_trunc('month',data_vencimento)::date mes,
        sum(valor) previsto,
        sum(valor) FILTER (WHERE status<>'pago' AND NOT coalesce(suspensa,false)
          AND data_vencimento<p_hoje) vencido
      FROM public.boletos_ativas WHERE data_vencimento>=p_grafico_inicio
        AND data_vencimento<p_grafico_fim GROUP BY 1) prev ON prev.mes=m.mes::date
    LEFT JOIN (SELECT date_trunc('month',data_pagamento)::date mes,sum(valor) valor FROM public.boletos_todos
      WHERE status='pago' AND data_pagamento>=p_grafico_inicio AND data_pagamento<p_grafico_fim GROUP BY 1) rec ON rec.mes=m.mes::date
  ),
  dispositivos AS (
    SELECT count(*) total,
      count(*) FILTER (WHERE is_pwa_installed=true) instalados,
      count(*) FILTER (WHERE last_access_at IS NULL OR last_access_at<now()-interval '7 days') sem_acesso
    FROM public.cliente_app_devices
  ),
  novas_vendas AS (SELECT count(*) total FROM public.novas_vendas WHERE status='aguardando_cadastro' AND cliente_id IS NULL),
  notificacoes AS (SELECT count(*) total FROM public.notificacao_logs
    WHERE created_at >= (p_hoje::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND created_at < ((p_hoje+1)::timestamp AT TIME ZONE 'America/Sao_Paulo') AND push_enviadas>0),
  vapid AS (SELECT count(DISTINCT chave) FILTER (WHERE chave IN ('vapid_public_key','vapid_private_key','vapid_subject'))=3 AS configurado
    FROM public.integracoes_credenciais WHERE provedor='web_push' AND ativo=true),
  atividade AS (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC),'[]'::jsonb) AS itens
    FROM (SELECT usuario,acao,entidade,created_at FROM public.logs_alteracoes ORDER BY created_at DESC LIMIT 8) l)
  SELECT jsonb_build_object(
    'clientes',to_jsonb(c),'boletos',to_jsonb(b)||jsonb_build_object('inadimplentes',i.total),
    'clientesProntasAcessoApp',p.total,'novasClientesRecentes',r.itens,
    'clientesAguardandoLiberacao',rv.itens,'comprovantesPendentes',cp.itens,
    'financeiroMensal',g.itens,'dispositivos',to_jsonb(d),
    'novasVendas',nv.total,'notificacoesHoje',nf.total,
    'webPushConfigurado',v.configurado,'atividadeRecente',a.itens
  ) FROM clientes_stats c,boletos_stats b,inadimplentes i,prontos p,recentes r,revisoes rv,
    comprovantes cp,grafico g,dispositivos d,novas_vendas nv,notificacoes nf,vapid v,atividade a;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_admin_forecast_page(p_limite integer DEFAULT 50, p_antes_criado timestamp with time zone DEFAULT NULL::timestamp with time zone, p_antes_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH pagina AS MATERIALIZED (
    SELECT id,nome_completo,cpf,quantidade_parcelas,consultora,
      data_atingiu_percentual,valor_contrato,ativo,created_at
    FROM public.clientes
    WHERE p_antes_criado IS NULL OR (created_at,id)<(p_antes_criado,p_antes_id)
    ORDER BY created_at DESC,id DESC
    LIMIT greatest(1,least(coalesce(p_limite,50),50))
  ), itens AS (
    SELECT p.created_at,p.id,jsonb_build_object(
      'cliente',to_jsonb(p),
      'parcelas',coalesce(b.parcelas,'[]'::jsonb),
      'contrato',NULL::jsonb,
      'crm',to_jsonb(cr)
    ) AS dados FROM pagina p
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(to_jsonb(b) ORDER BY b.numero_parcela,b.data_vencimento NULLS LAST) AS parcelas
      FROM (SELECT numero_parcela,total_parcelas,status,data_vencimento,
        data_pagamento,suspensa,created_at
        FROM public.boletos_ativas WHERE cliente_id=p.id) b
    ) b ON true
    LEFT JOIN LATERAL (
      SELECT cliente_cpf,campanha,origem,vendedor,status,created_at
      FROM public.crm_vendas_entrada
      WHERE regexp_replace(coalesce(cliente_cpf,''),'[^0-9]','','g')
        = regexp_replace(coalesce(p.cpf,''),'[^0-9]','','g')
      ORDER BY created_at DESC LIMIT 1
    ) cr ON true
  ), cursor_final AS (
    SELECT jsonb_build_object('criado',created_at,'id',id) AS valor
    FROM pagina ORDER BY created_at ASC,id ASC LIMIT 1
  )
  SELECT jsonb_build_object(
    'itens',(SELECT coalesce(jsonb_agg(dados ORDER BY created_at DESC,id DESC),'[]'::jsonb) FROM itens),
    'total',(SELECT count(*) FROM public.clientes),
    'cursor',(SELECT valor FROM cursor_final)
  );
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_cliente_financeiro_snapshot(p_cliente_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'boletos', (
      SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.numero_parcela), '[]'::jsonb)
      FROM (
        SELECT id,numero_parcela,total_parcelas,valor,data_vencimento,status,
               data_pagamento,comprovante_url,boleto_url
        FROM public.boletos_ativas WHERE cliente_id = p_cliente_id
        ORDER BY numero_parcela
      ) AS b
    ),
    'porcentagem_pagamento', public.porcentagem_pagamento(p_cliente_id),
    'pode_agendar', public.pode_agendar(p_cliente_id),
    'agenda_liberada', public.agenda_liberada(p_cliente_id)
  );
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_finance_client_funnel(p_bucket text, p_busca text, p_ordenacao text, p_pagina integer, p_limite integer, p_hoje date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE resultado jsonb;
BEGIN
  IF p_pagina < 1 OR p_pagina > 100000 OR p_limite < 1 OR p_limite > 100
      OR p_bucket NOT IN ('todos','aguardando_conferencia','ativos','suspensos','negativados','cancelados')
      OR p_ordenacao NOT IN ('venc','saldo','az','za') THEN
    RAISE EXCEPTION 'Filtro financeiro invalido';
  END IF;

  WITH latest AS MATERIALIZED (
    SELECT DISTINCT ON (boleto_id) boleto_id,juros,multa,desconto
    FROM public.financeiro_recebimentos
    ORDER BY boleto_id,(status_validacao='validado') DESC,created_at DESC
  ), agregado AS MATERIALIZED (
    SELECT b.cliente_id,count(*)::integer AS total,
      count(*) FILTER (WHERE NOT b.suspensa AND b.status::text='pago')::integer AS pagas,
      coalesce(sum(round(coalesce(b.valor,0),2)+round(coalesce(r.juros,0),2)
        +round(coalesce(r.multa,0),2)-round(coalesce(r.desconto,0),2))
        FILTER (WHERE b.suspensa OR b.status::text<>'pago'),0) AS saldo,
      count(*) FILTER (WHERE NOT b.suspensa AND b.status::text='nao_pago' AND b.data_vencimento<p_hoje)::integer AS vencidas,
      count(*) FILTER (WHERE NOT b.suspensa AND b.status::text='pendente_confirmacao')::integer AS aguardando,
      min(b.data_vencimento) FILTER (WHERE b.suspensa OR b.status::text<>'pago') AS proximo_vencimento
    FROM public.boletos_ativas b LEFT JOIN latest r ON r.boleto_id=b.id
    GROUP BY b.cliente_id
  ), vendas AS MATERIALIZED (
    SELECT DISTINCT ON (cliente_id) cliente_id,origem_venda FROM public.novas_vendas
    WHERE cliente_id IS NOT NULL AND origem_venda IS NOT NULL
    ORDER BY cliente_id,created_at,id
  ), todos AS MATERIALIZED (
    SELECT c.id AS cliente_id,c.nome_completo AS nome,c.cpf,c.status_contrato::text AS status_contrato,
      c.consultora AS vendedora,v.origem_venda AS campanha,a.total,a.pagas,a.saldo,a.vencidas,a.aguardando,a.proximo_vencimento,
      CASE WHEN c.status_contrato::text='cancelado' THEN 'cancelados'
        WHEN c.status_contrato::text='negativado' THEN 'negativados'
        WHEN c.status_contrato::text='suspenso' THEN 'suspensos'
        WHEN a.aguardando>0 THEN 'aguardando_conferencia' ELSE 'ativos' END AS bucket
    FROM agregado a JOIN public.clientes c ON c.id=a.cliente_id
      LEFT JOIN vendas v ON v.cliente_id=c.id
  ), filtrados AS MATERIALIZED (
    SELECT * FROM todos WHERE (p_bucket='todos' OR bucket=p_bucket)
      AND (coalesce(p_busca,'')='' OR concat_ws(' ',nome,cpf,vendedora,campanha) ILIKE '%' || p_busca || '%')
  ), pagina AS (
    SELECT * FROM filtrados ORDER BY
      CASE WHEN p_ordenacao='venc' THEN proximo_vencimento END ASC NULLS LAST,
      CASE WHEN p_ordenacao='saldo' THEN saldo END DESC NULLS LAST,
      CASE WHEN p_ordenacao='az' THEN nome END ASC NULLS LAST,
      CASE WHEN p_ordenacao='za' THEN nome END DESC NULLS LAST,
      cliente_id ASC
    LIMIT p_limite OFFSET (p_pagina-1)*p_limite
  )
  SELECT jsonb_build_object(
    'total',(SELECT count(*) FROM filtrados),
    'funis',jsonb_build_array(
      jsonb_build_object('bucket','aguardando_conferencia','total',(SELECT count(*) FROM todos WHERE bucket='aguardando_conferencia')),
      jsonb_build_object('bucket','ativos','total',(SELECT count(*) FROM todos WHERE bucket='ativos')),
      jsonb_build_object('bucket','todos','total',(SELECT count(*) FROM todos)),
      jsonb_build_object('bucket','suspensos','total',(SELECT count(*) FROM todos WHERE bucket='suspensos')),
      jsonb_build_object('bucket','negativados','total',(SELECT count(*) FROM todos WHERE bucket='negativados')),
      jsonb_build_object('bucket','cancelados','total',(SELECT count(*) FROM todos WHERE bucket='cancelados'))),
    'itens',(SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) FROM pagina p)
  ) INTO resultado;
  RETURN resultado;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_finance_receivables_page(p_inicio date, p_fim date, p_status text, p_busca text, p_pagina integer, p_limite integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE resultado jsonb;
BEGIN
  IF p_pagina < 1 OR p_pagina > 100000 OR p_limite < 1 OR p_limite > 100 THEN
    RAISE EXCEPTION 'Paginacao invalida';
  END IF;
  WITH latest AS MATERIALIZED (
    SELECT DISTINCT ON (boleto_id) boleto_id,status_validacao,juros,multa,desconto,valor_recebido,
      forma_pagamento,origem_boleto,origem,instituicao_financeira,instituicao_conta,data_pagamento,
      comprovante_url,external_payment_id,external_reference,observacao
    FROM public.financeiro_recebimentos
    ORDER BY boleto_id,(status_validacao='validado') DESC,created_at DESC
  ), filtrados AS MATERIALIZED (
    SELECT b.id,b.cliente_id,b.numero_parcela,b.total_parcelas,b.valor,b.data_vencimento,
      b.status,b.comprovante_url,b.data_pagamento,b.observacoes,b.created_at,b.updated_at,b.suspensa,
      c.nome_completo,c.cpf,
      r.status_validacao,r.juros,r.multa,r.desconto,r.valor_recebido,r.forma_pagamento,
      r.origem_boleto,r.origem,r.instituicao_financeira,r.instituicao_conta,
      r.data_pagamento AS recebimento_data,r.comprovante_url AS recebimento_comprovante,
      r.external_payment_id,r.external_reference,r.observacao
    FROM public.boletos_ativas b JOIN public.clientes c ON c.id=b.cliente_id
      LEFT JOIN latest r ON r.boleto_id=b.id
    WHERE (b.data_vencimento BETWEEN p_inicio AND p_fim OR b.data_vencimento IS NULL)
      AND (p_status='todos' OR p_status=CASE WHEN b.suspensa THEN 'suspensa'
        WHEN b.status::text='nao_pago' AND b.data_vencimento < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'vencido'
        ELSE b.status::text END)
      AND (coalesce(p_busca,'')='' OR concat_ws(' ',c.nome_completo,c.cpf,
        b.numero_parcela::text||'/'||b.total_parcelas::text,r.external_payment_id) ILIKE '%' || p_busca || '%')
  )
  SELECT jsonb_build_object('total',(SELECT count(*) FROM filtrados),
    'itens',(SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY page.data_vencimento,page.id),'[]'::jsonb)
      FROM (SELECT * FROM filtrados ORDER BY data_vencimento,id
        LIMIT p_limite OFFSET (p_pagina-1)*p_limite) page)) INTO resultado;
  RETURN resultado;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.loadtest_finance_summary(p_inicio date, p_fim date, p_hoje date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
WITH ids AS MATERIALIZED (
  SELECT id FROM public.boletos WHERE data_vencimento BETWEEN p_inicio AND p_fim
  UNION
  SELECT id FROM public.boletos WHERE data_vencimento BETWEEN p_hoje AND p_hoje + 90
  UNION
  SELECT id FROM public.boletos WHERE data_pagamento BETWEEN p_inicio AND p_fim
  UNION
  SELECT boleto_id FROM public.financeiro_recebimentos
    WHERE status_validacao = 'validado' AND data_pagamento BETWEEN p_inicio AND p_fim
), latest AS MATERIALIZED (
  SELECT DISTINCT ON (boleto_id) boleto_id,status_validacao,data_pagamento,valor_recebido
  FROM public.financeiro_recebimentos
  ORDER BY boleto_id,(status_validacao = 'validado') DESC,created_at DESC
), base AS MATERIALIZED (
  SELECT b.data_vencimento AS vencimento,b.status::text AS status,(b.suspensa OR b.arquivada) AS suspensa,
    CASE WHEN b.arquivada THEN 0 ELSE coalesce(b.valor,0) END::numeric AS previsto,
    CASE WHEN r.status_validacao = 'validado' THEN r.data_pagamento ELSE b.data_pagamento END AS data_recebida,
    CASE WHEN r.status_validacao = 'validado' THEN coalesce(r.valor_recebido,0)
         WHEN b.status::text = 'pago' THEN coalesce(b.valor,0) ELSE 0 END::numeric AS realizado,
    CASE WHEN coalesce(c.custo_total,0) > 0
      THEN (coalesce(greatest(0,coalesce(c.custo_total,0)-coalesce(c.valor_contrato,0)),0)
         + CASE WHEN coalesce(c.custo_total,0)-coalesce(c.valor_contrato,0) <= 0
             THEN coalesce(c.valor_contrato,0)*coalesce(c.taxa_administrativa_percentual,0)/100
             ELSE 0 END) / c.custo_total
      ELSE 0 END::numeric AS fracao_receita
  FROM ids JOIN public.boletos b ON b.id=ids.id
    JOIN public.clientes c ON c.id=b.cliente_id
    LEFT JOIN latest r ON r.boleto_id=b.id
), valores AS MATERIALIZED (
  SELECT *, vencimento BETWEEN p_inicio AND p_fim AS em_periodo,
    data_recebida BETWEEN p_inicio AND p_fim AS recebido_periodo,
    round(previsto*fracao_receita,2) AS receita_futura,
    round(realizado*fracao_receita,2) AS receita_realizada,
    (NOT suspensa AND status='nao_pago' AND vencimento < p_hoje) AS vencido
  FROM base
), totais AS (
  SELECT coalesce(sum(previsto) FILTER (WHERE em_periodo),0) AS a_receber,
    coalesce(sum(realizado) FILTER (WHERE recebido_periodo),0) AS recebido,
    coalesce(sum(previsto) FILTER (WHERE em_periodo AND vencido),0) AS vencido,
    count(*) FILTER (WHERE em_periodo AND status='pendente_confirmacao') AS aguardando,
    coalesce(sum(receita_realizada) FILTER (WHERE recebido_periodo),0) AS receita_realizada,
    coalesce(sum(receita_futura) FILTER (WHERE em_periodo AND status<>'pago'),0) AS receita_futura,
    coalesce(sum(previsto) FILTER (WHERE status<>'pago' AND NOT suspensa AND vencimento BETWEEN p_hoje AND p_hoje+30),0) AS dias30,
    coalesce(sum(previsto) FILTER (WHERE status<>'pago' AND NOT suspensa AND vencimento BETWEEN p_hoje AND p_hoje+60),0) AS dias60,
    coalesce(sum(previsto) FILTER (WHERE status<>'pago' AND NOT suspensa AND vencimento BETWEEN p_hoje AND p_hoje+90),0) AS dias90
  FROM valores
), meses AS (
  SELECT to_char(date_trunc('month',coalesce(data_recebida,vencimento)), 'MM/YYYY') AS label,
    date_trunc('month',coalesce(data_recebida,vencimento)) AS mes,
    round(coalesce(sum(previsto) FILTER (WHERE em_periodo),0),2) AS previsto,
    round(coalesce(sum(realizado) FILTER (WHERE recebido_periodo),0),2) AS realizado,
    round(coalesce(sum(previsto) FILTER (WHERE em_periodo AND vencido),0),2) AS vencido,
    round(coalesce(sum(receita_realizada) FILTER (WHERE recebido_periodo),0),2) AS "receitaRealizada",
    round(coalesce(sum(receita_futura) FILTER (WHERE em_periodo AND status<>'pago'),0),2) AS "receitaFutura"
  FROM valores WHERE em_periodo OR recebido_periodo
  GROUP BY date_trunc('month',coalesce(data_recebida,vencimento))
)
SELECT jsonb_build_object(
  'periodo',jsonb_build_object('inicio',p_inicio,'fim',p_fim),
  'kpis',jsonb_build_object('aReceber',round(t.a_receber,2),'recebido',round(t.recebido,2),
    'vencido',round(t.vencido,2),'aguardandoValidacao',t.aguardando,
    'divergencias',NULL,'divergenciasDisponiveis',false,
    'receitaAdministrativaRealizada',round(t.receita_realizada,2),
    'receitaAdministrativaFutura',round(t.receita_futura,2)),
  'previsao',jsonb_build_object('dias30',round(t.dias30,2),'dias60',round(t.dias60,2),'dias90',round(t.dias90,2)),
  'evolucao',(SELECT coalesce(jsonb_agg(to_jsonb(m)-'mes' ORDER BY m.mes),'[]'::jsonb) FROM meses m),
  'ultimaAtualizacao',now(),'truncado',false
) FROM totais t;
$function$
;

CREATE OR REPLACE FUNCTION public.novas_vendas_avancar_concluidas()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.acesso_app_liberado is true and (old.acesso_app_liberado is distinct from true) then
    update public.novas_vendas v
       set status = 'financeiro_concluido', updated_at = now()
     where v.cliente_id = new.id
       and v.status = 'aguardando_boletos'
       and exists (select 1 from public.boletos_ativas b where b.cliente_id = new.id);
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pode_agendar(p_cliente_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select
    exists(select 1 from public.clientes c where c.id = p_cliente_id)
    and exists(select 1 from public.boletos_ativas b where b.cliente_id = p_cliente_id)
    and public.porcentagem_pagamento(p_cliente_id) >= coalesce(
      (select c.percentual_minimo_agendar from public.clientes c where c.id = p_cliente_id),
      (select case
        when c.quantidade_parcelas in (12, 18, 24) then coalesce(r.percentual_12_24x, 60)
        when c.quantidade_parcelas = 36 then coalesce(r.percentual_36x, 70)
        else coalesce(r.percentual_48_72x, 80)
      end
      from public.clientes c
      left join public.regras_operacionais r on r.id = 1
      where c.id = p_cliente_id)
    );
$function$
;

CREATE OR REPLACE FUNCTION public.porcentagem_pagamento(p_cliente_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(
    round(
      (
        count(*) filter (where status = 'pago')::numeric
        / nullif(count(*)::numeric, 0)
      ) * 100,
      1
    ),
    0
  )::numeric
  from public.boletos_ativas
  where cliente_id = p_cliente_id;
$function$
;

CREATE OR REPLACE FUNCTION public.reorganizar_parcelas_cliente(p_cliente_id uuid, p_excluir_id uuid DEFAULT NULL::uuid, p_suspender_ids uuid[] DEFAULT '{}'::uuid[], p_usuario text DEFAULT 'admin'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_total integer;
  v_max_pago integer;
  v_idx integer := 0;
  v_boleto record;
  v_suspensa boolean;
  v_nova_data date;
  v_data_base date;
begin
  if not exists (select 1 from clientes where id = p_cliente_id) then
    raise exception 'Cliente não encontrada';
  end if;

  perform 1 from clientes where id = p_cliente_id for update;

  if p_excluir_id is not null then
    if not exists (select 1 from public.boletos_ativas where id = p_excluir_id and cliente_id = p_cliente_id) then
      raise exception 'Parcela não encontrada';
    end if;
    if exists (select 1 from public.boletos_ativas where id = p_excluir_id and cliente_id = p_cliente_id and status = 'pago') then
      raise exception 'Parcelas pagas não podem ser excluídas';
    end if;
    delete from public.boletos_ativas where id = p_excluir_id and cliente_id = p_cliente_id;
  end if;

  if exists (
    select 1 from public.boletos_ativas
    where cliente_id = p_cliente_id
      and id = any(coalesce(p_suspender_ids, '{}'))
      and status = 'pago'
  ) then
    raise exception 'Parcelas pagas nunca podem ser suspensas';
  end if;

  select coalesce(max(numero_parcela), 0) into v_max_pago
  from public.boletos_ativas where cliente_id = p_cliente_id and status = 'pago';

  select count(*) into v_total from public.boletos_ativas where cliente_id = p_cliente_id;
  if v_total < 1 or v_total > 240 then
    raise exception 'O contrato deve possuir entre 1 e 240 parcelas';
  end if;

  v_idx := 0;
  for v_boleto in
    select id from public.boletos_ativas
    where cliente_id = p_cliente_id and status <> 'pago'
    order by numero_parcela, id
  loop
    v_idx := v_idx + 1;
    update public.boletos_ativas set numero_parcela = -v_idx, total_parcelas = v_total where id = v_boleto.id;
  end loop;

  v_data_base := coalesce(
    (select min(data_vencimento) from public.boletos_ativas where cliente_id = p_cliente_id and status <> 'pago'),
    current_date
  );

  v_idx := 0;
  for v_boleto in
    select b.id, b.data_vencimento
    from public.boletos_ativas b
    where b.cliente_id = p_cliente_id and b.status <> 'pago'
    order by
      case when b.id = any(coalesce(p_suspender_ids, '{}')) then 1 else 0 end,
      b.numero_parcela,
      b.id
  loop
    v_idx := v_idx + 1;
    v_suspensa := v_boleto.id = any(coalesce(p_suspender_ids, '{}'));
    v_nova_data := (v_data_base + ((v_idx - 1) * interval '1 month'))::date;

    update public.boletos_ativas
    set numero_parcela = v_max_pago + v_idx,
        total_parcelas = v_total,
        data_vencimento = v_nova_data,
        suspensa = v_suspensa,
        suspensa_em = case when v_suspensa then coalesce(suspensa_em, now()) else suspensa_em end,
        suspensa_por = case when v_suspensa then p_usuario else suspensa_por end
    where id = v_boleto.id;
  end loop;

  update public.boletos_ativas
  set total_parcelas = v_total
  where cliente_id = p_cliente_id and status <> 'pago';

  update clientes set quantidade_parcelas = v_total where id = p_cliente_id;

  return v_total;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.salvar_plano_financeiro_cliente(p_cliente_id uuid, p_quantidade integer, p_valor_parcela numeric DEFAULT NULL::numeric, p_primeiro_vencimento date DEFAULT NULL::date, p_taxa_percentual numeric DEFAULT NULL::numeric, p_recalcular_abertas boolean DEFAULT true)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
begin
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 240 then
    raise exception 'A quantidade de parcelas deve estar entre 1 e 240';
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

  if p_taxa_percentual is not null then
    update public.clientes
       set taxa_administrativa_percentual = p_taxa_percentual
     where id = p_cliente_id;

    select id, valor_contrato, custo_total, taxa_administrativa_percentual, quantidade_parcelas
      into v_cliente
    from public.clientes
    where id = p_cliente_id;
  end if;

  select exists(select 1 from public.boletos_ativas where cliente_id = p_cliente_id)
    into v_tem_existentes;

  select coalesce(max(numero_parcela), 0)
    into v_max_protegida
  from public.boletos_ativas
  where cliente_id = p_cliente_id
    and status in ('pago', 'pendente_confirmacao');

  if p_quantidade < v_max_protegida then
    raise exception 'Não é possível reduzir para % parcelas: existe parcela paga ou em conferência até a parcela %', p_quantidade, v_max_protegida;
  end if;

  if p_valor_parcela is not null then
    if p_valor_parcela <= 0 then
      raise exception 'Valor da parcela inválido';
    end if;
    v_valor := round(p_valor_parcela, 2);
  else
    select valor
      into v_valor
    from public.boletos_ativas
    where cliente_id = p_cliente_id
      and status <> 'pago'
      and valor > 0
    order by numero_parcela
    limit 1;

    if v_valor is null then
      v_valor := round(coalesce(v_cliente.custo_total, 0) / p_quantidade, 2);
    end if;
  end if;

  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor de parcela válido';
  end if;

  if p_primeiro_vencimento is not null then
    v_anchor_data := p_primeiro_vencimento;
    v_anchor_numero := 1;
  else
    select data_vencimento, numero_parcela
      into v_anchor_data, v_anchor_numero
    from public.boletos_ativas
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
       select 1 from public.boletos_ativas
       where cliente_id = p_cliente_id
         and status not in ('pago', 'pendente_confirmacao')
         and data_vencimento is null
     ) then
    raise exception 'Informe o primeiro vencimento para corrigir o cronograma das parcelas em aberto';
  end if;

  delete from public.boletos_ativas
   where cliente_id = p_cliente_id
     and numero_parcela > p_quantidade
     and status not in ('pago', 'pendente_confirmacao');

  for v_numero in 1..p_quantidade loop
    if v_anchor_data is not null then
      v_vencimento := (v_anchor_data + make_interval(months => v_numero - v_anchor_numero))::date;
    else
      v_vencimento := null;
    end if;

    select *
      into v_parcela
    from public.boletos_ativas
    where cliente_id = p_cliente_id
      and numero_parcela = v_numero;

    if found then
      if v_parcela.status in ('pago', 'pendente_confirmacao') then
        update public.boletos_ativas
           set total_parcelas = p_quantidade
         where id = v_parcela.id;
      else
        update public.boletos_ativas
           set total_parcelas = p_quantidade,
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
        p_cliente_id, v_numero, p_quantidade, v_valor, v_vencimento, 'nao_pago'
      );
    end if;
  end loop;

  update public.clientes
     set quantidade_parcelas = p_quantidade
   where id = p_cliente_id;

  return query
    select b.*
    from public.boletos_ativas b
    where b.cliente_id = p_cliente_id
    order by b.numero_parcela;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.salvar_plano_financeiro_cliente_v2(p_cliente_id uuid, p_quantidade integer, p_valor_parcela numeric DEFAULT NULL::numeric, p_primeiro_vencimento date DEFAULT NULL::date, p_taxa_percentual numeric DEFAULT NULL::numeric, p_recalcular_abertas boolean DEFAULT true, p_valor_contrato numeric DEFAULT NULL::numeric, p_parcelas_em_aberto integer DEFAULT NULL::integer)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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

  select exists(select 1 from public.boletos_ativas where cliente_id = p_cliente_id)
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
    perform 1 from public.boletos_ativas where cliente_id = p_cliente_id for update;
    select count(*)::integer into v_protegidas
    from public.boletos_ativas
    where cliente_id = p_cliente_id and status in ('pago','pendente_confirmacao');
    v_quantidade_efetiva := v_protegidas + p_parcelas_em_aberto;
    if v_quantidade_efetiva > 240 then
      raise exception 'A soma das parcelas protegidas com o novo parcelamento supera 240';
    end if;
  end if;

  select coalesce(max(numero_parcela), 0)
    into v_max_protegida
  from public.boletos_ativas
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
    from public.boletos_ativas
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
    left join public.boletos_ativas b
      on b.cliente_id = p_cliente_id and b.numero_parcela = serie.numero
    where b.id is null or b.status not in ('pago', 'pendente_confirmacao');
    if v_anchor_numero is null then
      raise exception 'Não há parcelas em aberto para reagendar';
    end if;
  else
    select data_vencimento, numero_parcela
      into v_anchor_data, v_anchor_numero
    from public.boletos_ativas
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
       select 1 from public.boletos_ativas
       where cliente_id = p_cliente_id
         and status not in ('pago', 'pendente_confirmacao')
         and data_vencimento is null
     ) then
    raise exception 'Informe o primeiro vencimento para corrigir o cronograma das parcelas em aberto';
  end if;

  delete from public.boletos_ativas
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
    from public.boletos_ativas
    where cliente_id = p_cliente_id
      and numero_parcela = v_numero;

    if found then
      if v_parcela.status in ('pago', 'pendente_confirmacao') then
        update public.boletos_ativas
           set total_parcelas = v_quantidade_efetiva
         where id = v_parcela.id;
      else
        update public.boletos_ativas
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
      from public.boletos_ativas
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
    from public.boletos_ativas b
    where b.cliente_id = p_cliente_id
    order by b.numero_parcela;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.salvar_plano_financeiro_drawer(p_cliente_id uuid, p_quantidade integer, p_valor_parcela numeric, p_primeiro_vencimento date, p_valor_total_plano numeric, p_forma_pagamento text DEFAULT NULL::text, p_instituicao text DEFAULT NULL::text, p_dia_cobranca integer DEFAULT NULL::integer, p_status_plano text DEFAULT 'Ativa'::text, p_recalcular_abertas boolean DEFAULT true)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_tem_existentes boolean := false;
  v_anchor_data date;
  v_anchor_numero integer;
  v_max_protegida integer := 0;
  v_valor numeric(12,2);
  v_numero integer;
  v_parcela public.boletos%rowtype;
  v_vencimento date;
begin
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 240 then
    raise exception 'A quantidade de parcelas deve estar entre 1 e 240';
  end if;
  if p_valor_parcela is null or p_valor_parcela <= 0 then
    raise exception 'Informe um valor de parcela válido';
  end if;
  if p_valor_total_plano is null or p_valor_total_plano < 0 then
    raise exception 'Informe um valor total do plano válido';
  end if;
  if p_dia_cobranca is not null and (p_dia_cobranca < 1 or p_dia_cobranca > 31) then
    raise exception 'Dia de cobrança inválido';
  end if;
  if coalesce(p_status_plano, 'Ativa') not in ('Ativa', 'Suspensa') then
    raise exception 'Status do plano inválido';
  end if;

  perform 1 from public.clientes where id = p_cliente_id for update;
  if not found then raise exception 'Cliente não encontrada'; end if;

  select exists(select 1 from public.boletos_ativas where cliente_id = p_cliente_id)
    into v_tem_existentes;

  select coalesce(max(numero_parcela), 0)
    into v_max_protegida
  from public.boletos_ativas
  where cliente_id = p_cliente_id
    and status in ('pago', 'pendente_confirmacao');

  if p_quantidade < v_max_protegida then
    raise exception 'Não é possível reduzir para % parcelas: existe parcela paga ou em conferência até a parcela %',
      p_quantidade, v_max_protegida;
  end if;

  v_valor := round(p_valor_parcela, 2);

  if p_primeiro_vencimento is not null then
    v_anchor_data := p_primeiro_vencimento;
    v_anchor_numero := 1;
  else
    select data_vencimento, numero_parcela
      into v_anchor_data, v_anchor_numero
    from public.boletos_ativas
    where cliente_id = p_cliente_id and data_vencimento is not null
    order by numero_parcela
    limit 1;
  end if;

  if not v_tem_existentes and v_anchor_data is null then
    raise exception 'Informe o primeiro vencimento para gerar o financeiro';
  end if;

  delete from public.boletos_ativas
  where cliente_id = p_cliente_id
    and numero_parcela > p_quantidade
    and status not in ('pago', 'pendente_confirmacao');

  for v_numero in 1..p_quantidade loop
    if v_anchor_data is not null then
      v_vencimento := (v_anchor_data + make_interval(months => v_numero - v_anchor_numero))::date;
    else
      v_vencimento := null;
    end if;

    select * into v_parcela
    from public.boletos_ativas
    where cliente_id = p_cliente_id and numero_parcela = v_numero;

    if found then
      if v_parcela.status in ('pago', 'pendente_confirmacao') then
        update public.boletos_ativas
        set total_parcelas = p_quantidade
        where id = v_parcela.id;
      else
        update public.boletos_ativas
        set total_parcelas = p_quantidade,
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
        p_cliente_id, v_numero, p_quantidade, v_valor, v_vencimento, 'nao_pago'
      );
    end if;
  end loop;

  update public.clientes
  set quantidade_parcelas = p_quantidade,
      valor_total_plano = round(p_valor_total_plano, 2),
      valor_parcela_plano = v_valor,
      inicio_plano = coalesce(p_primeiro_vencimento, inicio_plano),
      forma_pagamento_plano = nullif(btrim(coalesce(p_forma_pagamento, '')), ''),
      instituicao_pagamento = nullif(btrim(coalesce(p_instituicao, '')), ''),
      dia_cobranca = p_dia_cobranca,
      status_plano = coalesce(p_status_plano, 'Ativa')
  where id = p_cliente_id;

  return query
    select b.*
    from public.boletos_ativas b
    where b.cliente_id = p_cliente_id
    order by b.numero_parcela;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.suspender_realocar_parcelas_cliente(p_cliente_id uuid, p_parcela_ids uuid[], p_usuario text DEFAULT 'admin'::text)
 RETURNS SETOF boletos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_total integer;
  v_encontradas integer;
  v_candidato integer := 1;
  v_boleto record;
  v_cursor date;
  v_dia integer;
  v_mes_base date;
  v_ultimo_dia integer;
  v_nova_data date;
begin
  if p_parcela_ids is null or coalesce(array_length(p_parcela_ids, 1), 0) = 0 then
    raise exception 'Selecione ao menos uma parcela em aberto';
  end if;

  perform 1 from public.clientes where id = p_cliente_id for update;
  if not found then raise exception 'Cliente não encontrada'; end if;

  select count(*) into v_encontradas
  from public.boletos_ativas
  where cliente_id = p_cliente_id and id = any(p_parcela_ids);

  if v_encontradas <> array_length(p_parcela_ids, 1) then
    raise exception 'Uma ou mais parcelas não pertencem a esta cliente';
  end if;

  if exists (
    select 1 from public.boletos_ativas
    where cliente_id = p_cliente_id
      and id = any(p_parcela_ids)
      and status in ('pago', 'pendente_confirmacao')
  ) then
    raise exception 'Parcelas pagas ou em conferência não podem ser suspensas';
  end if;

  update public.boletos_ativas
  set suspensa = true,
      suspensa_em = coalesce(suspensa_em, now()),
      suspensa_por = coalesce(suspensa_por, p_usuario)
  where cliente_id = p_cliente_id
    and id = any(p_parcela_ids)
    and status not in ('pago', 'pendente_confirmacao');

  select count(*) into v_total
  from public.boletos_ativas
  where cliente_id = p_cliente_id;

  if v_total < 1 or v_total > 240 then
    raise exception 'O contrato deve possuir entre 1 e 240 parcelas';
  end if;

  select max(data_vencimento) into v_cursor
  from public.boletos_ativas
  where cliente_id = p_cliente_id
    and (
      status in ('pago', 'pendente_confirmacao')
      or coalesce(suspensa, false) = false
    );

  if v_cursor is null then
    select max(data_vencimento) into v_cursor
    from public.boletos_ativas
    where cliente_id = p_cliente_id;
  end if;
  v_cursor := coalesce(v_cursor, current_date);

  select extract(day from coalesce(
           min(data_vencimento) filter (where data_vencimento is not null),
           current_date
         ))::integer
  into v_dia
  from public.boletos_ativas
  where cliente_id = p_cliente_id;

  update public.boletos_ativas
  set total_parcelas = v_total * 2
  where cliente_id = p_cliente_id;

  update public.boletos_ativas
  set numero_parcela = numero_parcela + v_total
  where cliente_id = p_cliente_id
    and status not in ('pago', 'pendente_confirmacao');

  for v_boleto in
    select id, suspensa, numero_parcela
    from public.boletos_ativas
    where cliente_id = p_cliente_id
      and status not in ('pago', 'pendente_confirmacao')
    order by
      case when coalesce(suspensa, false) then 1 else 0 end,
      numero_parcela,
      id
  loop
    while exists (
      select 1 from public.boletos_ativas
      where cliente_id = p_cliente_id
        and status in ('pago', 'pendente_confirmacao')
        and numero_parcela = v_candidato
    ) loop
      v_candidato := v_candidato + 1;
    end loop;

    if coalesce(v_boleto.suspensa, false) then
      v_mes_base := (date_trunc('month', v_cursor)::date + interval '1 month')::date;
      v_ultimo_dia := extract(day from ((date_trunc('month', v_mes_base) + interval '1 month - 1 day')::date))::integer;
      v_nova_data := make_date(
        extract(year from v_mes_base)::integer,
        extract(month from v_mes_base)::integer,
        least(v_dia, v_ultimo_dia)
      );
      v_cursor := v_nova_data;

      update public.boletos_ativas
      set numero_parcela = v_candidato,
          data_vencimento = v_nova_data
      where id = v_boleto.id;
    else
      update public.boletos_ativas
      set numero_parcela = v_candidato
      where id = v_boleto.id;
    end if;

    v_candidato := v_candidato + 1;
  end loop;

  update public.boletos_ativas
  set total_parcelas = v_total
  where cliente_id = p_cliente_id;

  update public.clientes
  set quantidade_parcelas = v_total
  where id = p_cliente_id;

  return query
    select b.*
    from public.boletos_ativas b
    where b.cliente_id = p_cliente_id
    order by b.numero_parcela;
end;
$function$
;

