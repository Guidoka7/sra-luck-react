-- Ciclos ativos separados do histórico; IDs, comprovantes e recebimentos permanecem íntegros.
alter table public.boletos add column if not exists arquivada boolean not null default false;
alter table public.boletos add column if not exists ciclo_financeiro_id uuid;
create table if not exists public.financeiro_ciclos (
 id uuid primary key default gen_random_uuid(), cliente_id uuid not null references public.clientes(id),
 versao integer not null, estado text not null check (estado in ('ativo','encerrado')),
 quantidade integer not null, carta numeric(14,2), taxa numeric(8,2), total_bruto numeric(14,2),
 credito_anterior numeric(14,2) not null default 0, saldo numeric(14,2),
 primeiro_vencimento date, idempotencia uuid unique, assinatura text, resultado jsonb,
 criado_por text not null, criado_em timestamptz not null default now(), encerrado_em timestamptz,
 unique(cliente_id,versao)
);
create unique index if not exists financeiro_ciclo_ativo on public.financeiro_ciclos(cliente_id) where estado='ativo';
alter table public.boletos add constraint boletos_ciclo_financeiro_fkey foreign key(ciclo_financeiro_id) references public.financeiro_ciclos(id);
alter table public.financeiro_ciclos enable row level security;
revoke all on public.financeiro_ciclos from public,anon,authenticated;
grant all on public.financeiro_ciclos to service_role;
drop index if exists public.uniq_boleto_por_parcela;
create unique index uniq_boleto_por_parcela on public.boletos(cliente_id,numero_parcela) where not arquivada;
create unique index if not exists boleto_ciclo_numero on public.boletos(ciclo_financeiro_id,numero_parcela) where ciclo_financeiro_id is not null;
create or replace view public.boletos_ativas with (security_invoker=true) as select * from public.boletos where not arquivada;
create or replace view public.boletos_historico with (security_invoker=true) as select * from public.boletos where arquivada;
create or replace view public.boletos_todos with (security_invoker=true) as select * from public.boletos;
revoke all on public.boletos_ativas,public.boletos_historico,public.boletos_todos from public,anon,authenticated;
grant all on public.boletos_ativas to service_role;
grant select on public.boletos_historico,public.boletos_todos to service_role;

create or replace function public.financeiro_proteger_ciclo() returns trigger language plpgsql set search_path=public as $$
begin
 if TG_OP='DELETE' then
  if old.arquivada then raise exception 'O histórico de contratos encerrados não pode ser excluído'; end if;
  return old;
 end if;
 if TG_OP='UPDATE' and old.arquivada and new is distinct from old then
  raise exception 'Parcela histórica: pagamentos e títulos do contrato anterior são imutáveis';
 end if;
 if TG_OP='INSERT' and new.ciclo_financeiro_id is null then
  select id into new.ciclo_financeiro_id from public.financeiro_ciclos where cliente_id=new.cliente_id and estado='ativo';
 end if;
 return new;
end $$;
drop trigger if exists financeiro_proteger_ciclo on public.boletos;
create trigger financeiro_proteger_ciclo before insert or update or delete on public.boletos for each row execute function public.financeiro_proteger_ciclo();

create or replace function public.financeiro_proteger_recebimento_historico() returns trigger language plpgsql set search_path=public as $$
declare v_id uuid;
begin
 v_id:=case when TG_OP='DELETE' then old.boleto_id else new.boleto_id end;
 perform 1 from public.boletos where id=v_id for share;
 if TG_OP='UPDATE' and exists(select 1 from public.boletos where id=old.boleto_id and arquivada) then raise exception 'Recebimento histórico não pode ser transferido ou alterado';end if;
 if exists(select 1 from public.boletos where id=v_id and arquivada) then raise exception 'Recebimento do contrato anterior: o crédito já foi abatido e o histórico não pode ser alterado';end if;
 if TG_OP='DELETE' then return old;end if;
 return new;
end $$;
drop trigger if exists financeiro_proteger_recebimento_historico on public.financeiro_recebimentos;
create trigger financeiro_proteger_recebimento_historico before insert or update or delete on public.financeiro_recebimentos for each row execute function public.financeiro_proteger_recebimento_historico();

create or replace function public.previa_renegociacao_cliente(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_taxa numeric,p_vencimento date)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_cliente record; v_credito numeric; v_total numeric; v_saldo numeric; v_assinatura text; v_versao integer; v_pagas integer;
begin
 select * into v_cliente from public.clientes where id=p_cliente_id;
 if not found then raise exception 'Cliente não encontrada'; end if;
 if p_quantidade is null or p_quantidade not between 1 and 240 or p_carta is null or p_carta<=0 or p_taxa is null or p_taxa<0 or p_taxa>999.99 or p_vencimento is null then raise exception 'Informe carta, taxa, quantidade (1 a 240) e primeiro vencimento válidos'; end if;
 if not exists(select 1 from public.boletos where cliente_id=p_cliente_id and not arquivada) then raise exception 'Não há contrato ativo para renegociar'; end if;
 if exists(select 1 from public.boletos where cliente_id=p_cliente_id and not arquivada and status='pendente_confirmacao') or exists(select 1 from public.financeiro_recebimentos where cliente_id=p_cliente_id and status_validacao not in ('validado','rejeitado')) then raise exception 'Concilie os pagamentos em conferência antes de renegociar'; end if;
 if exists(select 1 from public.boletos b where b.cliente_id=p_cliente_id and b.status='pago' and not exists(select 1 from public.financeiro_recebimentos r where r.boleto_id=b.id and r.status_validacao='validado')) then raise exception 'Há parcela paga sem recebimento conciliado. Revise a baixa antes de renegociar'; end if;
 if exists(select 1 from public.financeiro_recebimentos r join public.boletos b on b.id=r.boleto_id where r.cliente_id=p_cliente_id and r.status_validacao='validado' and b.status<>'pago') then raise exception 'Há recebimento parcial ou inconsistente. Concilie antes de renegociar'; end if;
 if exists(select 1 from public.boletos b where b.cliente_id=p_cliente_id and not b.arquivada and b.status<>'pago' and (b.external_charge_id is not null or b.conta_azul_id is not null or b.mercado_pago_id is not null or b.origem_boleto='externo' or exists(select 1 from public.conta_azul_vinculos v where v.boleto_id=b.id and v.estado<>'desvinculado'))) then raise exception 'Há cobrança externa em aberto. Cancele e desvincule na origem antes de renegociar para evitar cobrança duplicada'; end if;
 select coalesce(sum(greatest(0,r.valor_recebido-coalesce(r.juros,0)-coalesce(r.multa,0))),0) into v_credito from public.financeiro_recebimentos r where r.cliente_id=p_cliente_id and r.status_validacao='validado';
 v_total:=round(p_carta*(1+p_taxa/100),2);v_saldo:=round(v_total-v_credito,2);
 if v_saldo<=0 then raise exception 'O crédito quitado cobre o novo total. Não gere novas cobranças'; end if;
 if v_saldo*100<p_quantidade then raise exception 'Saldo insuficiente para parcelas de pelo menos R$ 0,01'; end if;
 select count(*) into v_pagas from public.boletos where cliente_id=p_cliente_id and status='pago';
 select coalesce(max(versao),0)+1 into v_versao from public.financeiro_ciclos where cliente_id=p_cliente_id;
 select md5(coalesce(string_agg(id::text||':'||status::text||':'||valor::text||':'||coalesce(data_vencimento::text,'')||':'||arquivada::text,',' order by id),'')) into v_assinatura from public.boletos where cliente_id=p_cliente_id;
 v_assinatura:=md5(v_assinatura||':'||v_credito::text||':'||v_versao::text||':'||p_quantidade||':'||p_carta||':'||p_taxa||':'||p_vencimento);
 return jsonb_build_object('quantidade',p_quantidade,'totalBruto',v_total,'creditoAnterior',v_credito,'saldo',v_saldo,'parcelaMinima',floor(v_saldo*100/p_quantidade)/100,'parcelaMaxima',ceil(v_saldo*100/p_quantidade)/100,'pagasHistoricas',v_pagas,'primeiroVencimento',p_vencimento,'versao',v_versao,'assinatura',v_assinatura);
end $$;

create or replace function public.renegociar_plano_financeiro_v3(p_cliente_id uuid,p_quantidade integer,p_carta numeric,p_taxa numeric,p_vencimento date,p_idempotencia uuid,p_assinatura text,p_usuario text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v record;v_previa jsonb;v_antigo uuid;v_novo uuid;v_versao integer;v_centavos bigint;v_base bigint;v_resto integer;v_resultado jsonb;
begin
 if p_idempotencia is null or p_assinatura is null or nullif(trim(p_usuario),'') is null then raise exception 'Confirmação da renegociação inválida'; end if;
 perform 1 from public.clientes where id=p_cliente_id for update;
 select * into v from public.financeiro_ciclos where idempotencia=p_idempotencia;
 if found then
  if v.cliente_id<>p_cliente_id or v.assinatura<>p_assinatura then raise exception 'Identificador de operação já usado com outros dados'; end if;
  return v.resultado;
 end if;
 perform 1 from public.boletos where cliente_id=p_cliente_id for update;
 perform 1 from public.financeiro_recebimentos where cliente_id=p_cliente_id for update;
 v_previa:=public.previa_renegociacao_cliente(p_cliente_id,p_quantidade,p_carta,p_taxa,p_vencimento);
 if v_previa->>'assinatura'<>p_assinatura then raise exception 'O financeiro mudou desde a prévia. Confira novamente antes de confirmar'; end if;
 select id into v_antigo from public.financeiro_ciclos where cliente_id=p_cliente_id and estado='ativo';
 if v_antigo is null then
  insert into public.financeiro_ciclos(cliente_id,versao,estado,quantidade,criado_por)
  select p_cliente_id,1,'ativo',count(*),p_usuario from public.boletos where cliente_id=p_cliente_id and not arquivada returning id into v_antigo;
  update public.boletos set ciclo_financeiro_id=v_antigo where cliente_id=p_cliente_id and not arquivada;
 end if;
 select coalesce(max(versao),0)+1 into v_versao from public.financeiro_ciclos where cliente_id=p_cliente_id;
 update public.financeiro_ciclos set estado='encerrado',encerrado_em=now() where id=v_antigo;
 update public.boletos set arquivada=true where cliente_id=p_cliente_id and not arquivada;
 insert into public.financeiro_ciclos(cliente_id,versao,estado,quantidade,carta,taxa,total_bruto,credito_anterior,saldo,primeiro_vencimento,idempotencia,assinatura,criado_por)
 values(p_cliente_id,v_versao,'ativo',p_quantidade,p_carta,p_taxa,(v_previa->>'totalBruto')::numeric,(v_previa->>'creditoAnterior')::numeric,(v_previa->>'saldo')::numeric,p_vencimento,p_idempotencia,p_assinatura,p_usuario) returning id into v_novo;
 v_centavos:=round((v_previa->>'saldo')::numeric*100);v_base:=v_centavos/p_quantidade;v_resto:=v_centavos%p_quantidade;
 insert into public.boletos(cliente_id,numero_parcela,total_parcelas,valor,data_vencimento,status,ciclo_financeiro_id)
 select p_cliente_id,i,p_quantidade,(v_base+case when i<=v_resto then 1 else 0 end)::numeric/100,(p_vencimento+(i-1)*interval '1 month')::date,'nao_pago',v_novo from generate_series(1,p_quantidade) i;
 update public.clientes set quantidade_parcelas=p_quantidade,valor_contrato=p_carta,taxa_administrativa_percentual=p_taxa,valor_total_plano=(v_previa->>'saldo')::numeric,valor_parcela_plano=(v_previa->>'parcelaMaxima')::numeric,updated_at=now() where id=p_cliente_id;
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_usuario,'renegociou_plano_financeiro','clientes',p_cliente_id,jsonb_build_object('ciclo_anterior',v_antigo,'ciclo_novo',v_novo,'novo_contrato_total',p_quantidade,'total_bruto',v_previa->'totalBruto','credito_anterior',v_previa->'creditoAnterior','saldo',v_previa->'saldo','primeiro_vencimento',p_vencimento,'idempotencia',p_idempotencia,'pagas_historicas',v_previa->'pagasHistoricas'));
 select v_previa||jsonb_build_object('cicloId',v_novo,'versao',v_versao,'boletos',jsonb_agg(to_jsonb(b) order by b.numero_parcela)) into v_resultado from public.boletos b where b.ciclo_financeiro_id=v_novo;
 update public.financeiro_ciclos set resultado=v_resultado where id=v_novo;
 return v_resultado;
end $$;
revoke all on function public.previa_renegociacao_cliente(uuid,integer,numeric,numeric,date) from public,anon,authenticated;
revoke all on function public.renegociar_plano_financeiro_v3(uuid,integer,numeric,numeric,date,uuid,text,text) from public,anon,authenticated;
grant execute on function public.previa_renegociacao_cliente(uuid,integer,numeric,numeric,date) to service_role;
grant execute on function public.renegociar_plano_financeiro_v3(uuid,integer,numeric,numeric,date,uuid,text,text) to service_role;

create or replace function public.reagendar_ciclo_financeiro(p_cliente_id uuid,p_vencimento date,p_usuario text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_primeira integer;v_resultado jsonb;
begin
 perform 1 from public.clientes where id=p_cliente_id for update;
 if p_vencimento is null then raise exception 'Informe o primeiro vencimento';end if;
 select min(numero_parcela) into v_primeira from public.boletos_ativas where cliente_id=p_cliente_id and status not in ('pago','pendente_confirmacao');
 if v_primeira is null then raise exception 'Não há parcelas em aberto';end if;
 update public.boletos_ativas set data_vencimento=(p_vencimento+(numero_parcela-v_primeira)*interval '1 month')::date where cliente_id=p_cliente_id and status not in ('pago','pendente_confirmacao');
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_usuario,'reagendou_ciclo_financeiro','clientes',p_cliente_id,jsonb_build_object('primeiro_vencimento',p_vencimento,'preservou_valores',true));
 select jsonb_build_object('boletos',jsonb_agg(to_jsonb(b) order by numero_parcela),'plano',jsonb_build_object('quantidadeParcelas',max(total_parcelas))) into v_resultado from public.boletos_ativas b where cliente_id=p_cliente_id;
 return v_resultado;
end $$;
revoke all on function public.reagendar_ciclo_financeiro(uuid,date,text) from public,anon,authenticated;
grant execute on function public.reagendar_ciclo_financeiro(uuid,date,text) to service_role;
