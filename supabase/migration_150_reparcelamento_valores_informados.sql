-- O novo plano é definido pela operação: valores/quantidades, sem crédito automático.
alter table public.clientes add column if not exists plano_financeiro_original jsonb;

create or replace function public.financeiro_plano_original(p_cliente_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c record;d jsonb;b record;v_ciclo uuid;q integer;v_valor numeric;carta numeric;inicio date;
begin
 select * into c from public.clientes where id=p_cliente_id;
 if not found then return null;end if;
 if c.plano_financeiro_original is not null then return c.plano_financeiro_original;end if;
 select detalhes into d from public.logs_alteracoes where entidade_id=p_cliente_id::text and acao in ('criou_plano_financeiro','gerou_parcelas') and detalhes ? 'quantidade_parcelas' order by created_at,id limit 1;
 select id into v_ciclo from public.financeiro_ciclos where cliente_id=p_cliente_id order by versao limit 1;
 select count(*) as quantidade,min(data_vencimento) as inicio,sum(valor) as total into b from public.boletos where cliente_id=p_cliente_id and (v_ciclo is null or ciclo_financeiro_id=v_ciclo);
 if b.quantidade=0 then return null;end if;
 q:=coalesce((d->>'quantidade_parcelas')::integer,b.quantidade::integer);
 select coalesce((d->>'valor_parcela')::numeric,bo.valor) into v_valor from public.boletos bo where cliente_id=p_cliente_id and (v_ciclo is null or ciclo_financeiro_id=v_ciclo) order by numero_parcela limit 1;
 carta:=coalesce((d->>'carta_credito')::numeric,c.valor_contrato);
 inicio:=coalesce((d->>'primeiro_vencimento')::date,c.inicio_plano,b.inicio);
 return jsonb_build_object('carta',carta,'inicio',inicio,'quantidade',q,'valorParcela',v_valor);
end $$;

create or replace function public.previa_reparcelamento_manual(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_vencimento date,p_faixas jsonb,p_total_referencia numeric default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare total numeric;d jsonb;sig text;pagas integer;
begin
 if not exists(select 1 from public.clientes where id=p_cliente_id) then raise exception 'Cliente não encontrada';end if;
 if p_carta is null or p_carta<=0 or p_vencimento is null or p_quantidade is null or p_quantidade not between 1 and 240 then raise exception 'Informe carta, quantidade e próximo vencimento válidos';end if;
 if jsonb_typeof(p_faixas) is distinct from 'array' then raise exception 'Informe os valores das parcelas';end if;
 if exists(select 1 from jsonb_array_elements(p_faixas) f where f->>'valor' is null) then
  if p_total_referencia is null or p_total_referencia<=0 then raise exception 'Informe o total do plano para calcular a última faixa';end if;
  total:=round(p_total_referencia,2);
 else
  select sum((f->>'quantidade')::numeric*(f->>'valor')::numeric) into total from jsonb_array_elements(p_faixas) f;
 end if;
 d:=public.financeiro_distribuir_faixas(p_faixas,p_quantidade,total);
 if exists(select 1 from public.boletos where cliente_id=p_cliente_id and not arquivada and status='pendente_confirmacao') then raise exception 'Confira o pagamento pendente antes de atualizar o plano';end if;
 if exists(select 1 from public.boletos b where b.cliente_id=p_cliente_id and not b.arquivada and b.status<>'pago' and (b.external_charge_id is not null or b.conta_azul_id is not null or b.mercado_pago_id is not null or b.origem_boleto='externo' or exists(select 1 from public.conta_azul_vinculos v where v.boleto_id=b.id and v.estado<>'desvinculado'))) then raise exception 'Cancele a cobrança externa em aberto na origem antes de substituir o plano';end if;
 select count(*) into pagas from public.boletos where cliente_id=p_cliente_id and status='pago';
 select md5(coalesce(string_agg(id::text||':'||status::text||':'||valor::text||':'||coalesce(data_vencimento::text,'')||':'||arquivada::text,',' order by id),'')) into sig from public.boletos where cliente_id=p_cliente_id;
 sig:=md5(sig||':'||p_carta||':'||p_vencimento||':'||p_quantidade||':'||p_faixas::text||':'||total);
 return (d-'valores')||jsonb_build_object('quantidade',p_quantidade,'totalPlano',total,'totalBruto',total,'saldo',total,'carta',p_carta,'taxaAdministrativaValor',total-p_carta,'primeiroVencimento',p_vencimento,'pagasAnteriores',pagas,'assinatura',sig);
end $$;

create or replace function public.salvar_reparcelamento_manual(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_vencimento date,p_faixas jsonb,p_total_referencia numeric,p_idempotencia uuid,p_assinatura text,p_usuario text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p jsonb;d jsonb;r jsonb;anterior uuid;novo uuid;v integer;existente record;orig jsonb;tem_plano boolean;taxa numeric;
begin
 if p_idempotencia is null or p_assinatura is null or nullif(trim(p_usuario),'') is null then raise exception 'Confirmação inválida';end if;
 perform 1 from public.clientes where id=p_cliente_id for update;
 select * into existente from public.financeiro_ciclos where idempotencia=p_idempotencia;
 if found then
  if existente.cliente_id<>p_cliente_id or existente.assinatura<>p_assinatura then raise exception 'Operação já usada com outros dados';end if;
  return existente.resultado;
 end if;
 perform 1 from public.boletos where cliente_id=p_cliente_id for update;
 perform 1 from public.financeiro_recebimentos where cliente_id=p_cliente_id for update;
 p:=public.previa_reparcelamento_manual(p_cliente_id,p_quantidade,p_carta,p_vencimento,p_faixas,p_total_referencia);
 if p->>'assinatura'<>p_assinatura then raise exception 'As parcelas mudaram. Confira a prévia novamente';end if;
 d:=public.financeiro_distribuir_faixas(p_faixas,p_quantidade,(p->>'totalPlano')::numeric);
 orig:=public.financeiro_plano_original(p_cliente_id);
 tem_plano:=exists(select 1 from public.boletos where cliente_id=p_cliente_id and not arquivada);
 if orig is null then orig:=jsonb_build_object('carta',p_carta,'inicio',p_vencimento,'quantidade',p_quantidade,'valorParcela',(d->'valores'->>0)::numeric,'faixas',d->'faixas');end if;
 update public.clientes set plano_financeiro_original=orig where id=p_cliente_id and plano_financeiro_original is null;
 select id into anterior from public.financeiro_ciclos where cliente_id=p_cliente_id and estado='ativo';
 if tem_plano and anterior is null then
  insert into public.financeiro_ciclos(cliente_id,versao,estado,quantidade,carta,saldo,primeiro_vencimento,resultado,criado_por)
  select p_cliente_id,1,'ativo',count(*),(orig->>'carta')::numeric,sum(valor),min(data_vencimento),jsonb_build_object('original',orig),p_usuario from public.boletos where cliente_id=p_cliente_id and not arquivada returning id into anterior;
  update public.boletos set ciclo_financeiro_id=anterior where cliente_id=p_cliente_id and not arquivada;
 end if;
 update public.financeiro_ciclos set estado='encerrado',encerrado_em=now() where id=anterior;
 update public.boletos set arquivada=true where cliente_id=p_cliente_id and not arquivada;
 select coalesce(max(versao),0)+1 into v from public.financeiro_ciclos where cliente_id=p_cliente_id;
 taxa:=greatest(0,round(((p->>'totalPlano')::numeric-p_carta)/p_carta*100,2));
 insert into public.financeiro_ciclos(cliente_id,versao,estado,quantidade,carta,taxa,total_bruto,credito_anterior,saldo,primeiro_vencimento,idempotencia,assinatura,criado_por)
 values(p_cliente_id,v,'ativo',p_quantidade,p_carta,taxa,(p->>'totalPlano')::numeric,0,(p->>'totalPlano')::numeric,p_vencimento,p_idempotencia,p_assinatura,p_usuario) returning id into novo;
 update public.clientes set valor_contrato=p_carta,taxa_administrativa_percentual=taxa,quantidade_parcelas=p_quantidade,valor_total_plano=(p->>'totalPlano')::numeric,valor_parcela_plano=(d->'valores'->>0)::numeric,inicio_plano=coalesce(inicio_plano,(orig->>'inicio')::date),percentual_minimo_agendar=null,updated_at=now() where id=p_cliente_id;
 insert into public.boletos(cliente_id,numero_parcela,total_parcelas,valor,data_vencimento,status,ciclo_financeiro_id)
 select p_cliente_id,i,p_quantidade,(d->'valores'->>(i-1))::numeric,(p_vencimento+(i-1)*interval '1 month')::date,'nao_pago',novo from generate_series(1,p_quantidade)i;
 select p||jsonb_build_object('cicloId',novo,'versao',v,'original',orig,'boletos',jsonb_agg(to_jsonb(b) order by b.numero_parcela)) into r from public.boletos b where ciclo_financeiro_id=novo;
 update public.financeiro_ciclos set resultado=r where id=novo;
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_usuario,case when tem_plano then 'renegociou_plano_financeiro' else 'criou_plano_financeiro' end,'clientes',p_cliente_id,jsonb_build_object('novo_contrato_total',p_quantidade,'quantidade_parcelas',p_quantidade,'valor_total_plano',p->'totalPlano','valor_parcela',d->'faixas'->0->'valorMinimo','primeiro_vencimento',p_vencimento,'carta_credito',p_carta,'faixas',d->'faixas','valor_informado',true,'sem_abatimento_automatico',true,'ciclo_anterior',anterior,'ciclo_novo',novo));
 return r;
end $$;
revoke all on function public.financeiro_plano_original(uuid) from public,anon,authenticated;
revoke all on function public.previa_reparcelamento_manual(uuid,integer,numeric,date,jsonb,numeric) from public,anon,authenticated;
revoke all on function public.salvar_reparcelamento_manual(uuid,integer,numeric,date,jsonb,numeric,uuid,text,text) from public,anon,authenticated;
grant execute on function public.financeiro_plano_original(uuid) to service_role;
grant execute on function public.previa_reparcelamento_manual(uuid,integer,numeric,date,jsonb,numeric) to service_role;
grant execute on function public.salvar_reparcelamento_manual(uuid,integer,numeric,date,jsonb,numeric,uuid,text,text) to service_role;
