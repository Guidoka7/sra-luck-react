-- Flex: faixas de quantidade/valor; a última faixa pode distribuir o saldo restante.
create or replace function public.financeiro_distribuir_faixas(p_faixas jsonb,p_quantidade integer,p_saldo numeric)
returns jsonb language plpgsql set search_path=public as $$
declare f jsonb;i integer:=0;q integer;n integer:=0;v numeric;usado numeric:=0;restante bigint;base bigint;sobra integer;j integer;valores jsonb:='[]';faixas jsonb:='[]';primeira integer;lo numeric;hi numeric;
begin
 if jsonb_typeof(p_faixas) is distinct from 'array' or jsonb_array_length(p_faixas) not between 1 and 20 then raise exception 'Informe de 1 a 20 faixas de parcelas';end if;
 if p_quantidade is null or p_quantidade not between 1 and 240 or p_saldo is null or p_saldo<=0 then raise exception 'Quantidade ou saldo inválido';end if;
 for f in select value from jsonb_array_elements(p_faixas) loop
  i:=i+1;
  if coalesce((f->>'quantidade')::numeric,0)<>trunc(coalesce((f->>'quantidade')::numeric,0)) then raise exception 'A quantidade de cada faixa deve ser inteira';end if;
  q:=(f->>'quantidade')::integer;
  if q is null or q not between 1 and 240 then raise exception 'Cada faixa deve ter de 1 a 240 parcelas';end if;
  primeira:=n+1;n:=n+q;
  if n>p_quantidade then raise exception 'A soma das faixas ultrapassa a quantidade do contrato';end if;
  if f->>'valor' is null then
   if i<>jsonb_array_length(p_faixas) then raise exception 'Somente a última faixa pode usar o saldo automático';end if;
   restante:=round((p_saldo-usado)*100);
   if restante<q then raise exception 'Os valores das primeiras faixas excedem o saldo disponível';end if;
   base:=restante/q;sobra:=restante%q;lo:=base::numeric/100;hi:=(base+case when sobra>0 then 1 else 0 end)::numeric/100;
   for j in 1..q loop valores:=valores||jsonb_build_array((base+case when j<=sobra then 1 else 0 end)::numeric/100);end loop;
   usado:=usado+restante::numeric/100;
  else
   v:=(f->>'valor')::numeric;
   if v is null or v<=0 or v<>round(v,2) then raise exception 'Informe um valor positivo com no máximo duas casas decimais';end if;
   lo:=v;hi:=v;usado:=usado+q*v;
   for j in 1..q loop valores:=valores||jsonb_build_array(v);end loop;
  end if;
  faixas:=faixas||jsonb_build_array(jsonb_build_object('quantidade',q,'primeira',primeira,'ultima',n,'valorMinimo',lo,'valorMaximo',hi));
 end loop;
 if n<>p_quantidade then raise exception 'A soma das faixas deve ser igual à quantidade do contrato';end if;
 if usado<>round(p_saldo,2) then raise exception 'A soma das faixas (%) deve corresponder ao saldo (%). Deixe o valor da última faixa em branco para distribuir o restante',usado,p_saldo;end if;
 select min(value::numeric),max(value::numeric) into lo,hi from jsonb_array_elements_text(valores);
 return jsonb_build_object('faixas',faixas,'valores',valores,'faixasConfiguradas',p_faixas,'parcelaMinima',lo,'parcelaMaxima',hi);
end $$;

create or replace function public.previa_plano_financeiro_flex(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_taxa numeric,p_vencimento date,p_faixas jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p jsonb;d jsonb;c record;
begin
 select * into c from public.clientes where id=p_cliente_id;
 if not found then raise exception 'Cliente não encontrada';end if;
 if p_quantidade is null or p_quantidade not between 1 and 240 or p_carta is null or p_carta<=0 or p_taxa is null or p_taxa<0 or p_taxa>999.99 or p_vencimento is null then raise exception 'Informe carta, taxa, quantidade e primeiro vencimento válidos';end if;
 if exists(select 1 from public.boletos where cliente_id=p_cliente_id) then
  p:=public.previa_renegociacao_cliente(p_cliente_id,p_quantidade,p_carta,p_taxa,p_vencimento);
 else
  p:=jsonb_build_object('quantidade',p_quantidade,'totalBruto',round(p_carta*(1+p_taxa/100),2),'saldo',round(p_carta*(1+p_taxa/100),2),'creditoAnterior',0,'pagasHistoricas',0,'primeiroVencimento',p_vencimento,'assinatura',md5(c.id::text||':'||c.updated_at::text||':'||p_quantidade||':'||p_carta||':'||p_taxa||':'||p_vencimento));
 end if;
 d:=public.financeiro_distribuir_faixas(p_faixas,p_quantidade,(p->>'saldo')::numeric);
 return p||d||jsonb_build_object('assinaturaBase',p->>'assinatura','assinatura',md5((p->>'assinatura')||':'||p_faixas::text));
end $$;

create or replace function public.salvar_plano_financeiro_flex(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_taxa numeric,p_vencimento date,p_faixas jsonb,p_idempotencia uuid,p_assinatura text,p_usuario text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p jsonb;r jsonb;existente record;ciclo uuid;novo boolean;
begin
 if p_idempotencia is null or p_assinatura is null or nullif(trim(p_usuario),'') is null then raise exception 'Confirmação do contrato Flex inválida';end if;
 perform 1 from public.clientes where id=p_cliente_id for update;
 select * into existente from public.financeiro_ciclos where idempotencia=p_idempotencia;
 if found then
  if existente.cliente_id<>p_cliente_id or existente.assinatura<>p_assinatura then raise exception 'Identificador de operação já usado com outros dados';end if;
  return existente.resultado;
 end if;
 perform 1 from public.boletos where cliente_id=p_cliente_id for update;
 perform 1 from public.financeiro_recebimentos where cliente_id=p_cliente_id for update;
 p:=public.previa_plano_financeiro_flex(p_cliente_id,p_quantidade,p_carta,p_taxa,p_vencimento,p_faixas);
 if p->>'assinatura'<>p_assinatura then raise exception 'O financeiro mudou desde a prévia. Confira novamente antes de confirmar';end if;
 novo:=not exists(select 1 from public.boletos where cliente_id=p_cliente_id);
 if novo then
  insert into public.financeiro_ciclos(cliente_id,versao,estado,quantidade,carta,taxa,total_bruto,saldo,primeiro_vencimento,idempotencia,assinatura,criado_por)
  values(p_cliente_id,1,'ativo',p_quantidade,p_carta,p_taxa,(p->>'totalBruto')::numeric,(p->>'saldo')::numeric,p_vencimento,p_idempotencia,p_assinatura,p_usuario) returning id into ciclo;
  update public.clientes set valor_contrato=p_carta,taxa_administrativa_percentual=p_taxa where id=p_cliente_id;
  perform public.salvar_plano_financeiro_cliente(p_cliente_id,p_quantidade,ceil((p->>'saldo')::numeric*100/p_quantidade)/100,p_vencimento,p_taxa,true);
 else
  r:=public.renegociar_plano_financeiro_v3(p_cliente_id,p_quantidade,p_carta,p_taxa,p_vencimento,p_idempotencia,p->>'assinaturaBase',p_usuario);
  ciclo:=(r->>'cicloId')::uuid;
 end if;
 update public.boletos b set valor=(p->'valores'->>(b.numero_parcela-1))::numeric where b.ciclo_financeiro_id=ciclo;
 update public.clientes set quantidade_parcelas=p_quantidade,valor_total_plano=(p->>'saldo')::numeric,valor_parcela_plano=(p->'valores'->>0)::numeric,updated_at=now() where id=p_cliente_id;
 select (p-'valores'-'assinaturaBase')||jsonb_build_object('cicloId',ciclo,'versao',fc.versao,'boletos',jsonb_agg(to_jsonb(b) order by b.numero_parcela)) into r
 from public.boletos b join public.financeiro_ciclos fc on fc.id=b.ciclo_financeiro_id where fc.id=ciclo group by fc.versao;
 update public.financeiro_ciclos set assinatura=p_assinatura,resultado=r where id=ciclo;
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_usuario,case when novo then 'criou_plano_financeiro' else 'configurou_faixas_flex' end,'clientes',p_cliente_id,jsonb_build_object('quantidade_parcelas',p_quantidade,'faixas',p->'faixas','saldo',p->'saldo','ciclo_id',ciclo,'idempotencia',p_idempotencia));
 return r;
end $$;
revoke all on function public.financeiro_distribuir_faixas(jsonb,integer,numeric) from public,anon,authenticated;
revoke all on function public.previa_plano_financeiro_flex(uuid,integer,numeric,numeric,date,jsonb) from public,anon,authenticated;
revoke all on function public.salvar_plano_financeiro_flex(uuid,integer,numeric,numeric,date,jsonb,uuid,text,text) from public,anon,authenticated;
grant execute on function public.previa_plano_financeiro_flex(uuid,integer,numeric,numeric,date,jsonb) to service_role;
grant execute on function public.salvar_plano_financeiro_flex(uuid,integer,numeric,numeric,date,jsonb,uuid,text,text) to service_role;
