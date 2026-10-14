-- migration_147_ciclos_parcelamento_renegociacao.sql
-- EXPAND ONLY. Esta migração exige homologação isolada antes de produção.
-- Mantém UUID dos boletos históricos, comprovantes, recebimentos e Conta Azul.
-- Não apaga, renumera ou desassocia títulos antigos.
create table if not exists public.ciclos_parcelamento (
 id uuid primary key default gen_random_uuid(),
 cliente_id uuid not null references public.clientes(id) on delete restrict,
 versao integer not null check (versao >= 1),
 ativo boolean not null default true,
 criado_em timestamptz not null default now(),
 encerrado_em timestamptz,
 substituido_por uuid references public.ciclos_parcelamento(id),
 total_parcelas integer not null check (total_parcelas between 1 and 240),
 valor_parcela numeric(12,2),
 primeiro_vencimento date,
 valor_contrato numeric(14,2),
 taxa_percentual numeric(8,2),
 credito_anterior_informativo numeric(14,2) not null default 0,
 autor text,
 motivo text,
 unique(cliente_id, versao)
);
create unique index if not exists uniq_ciclo_ativo_cliente
 on public.ciclos_parcelamento(cliente_id) where ativo=true;
alter table public.boletos
 add column if not exists ciclo_parcelamento_id uuid references public.ciclos_parcelamento(id);
-- Backfill idempotente. Não modifica valores, status ou IDs preexistentes.
insert into public.ciclos_parcelamento(cliente_id,versao,total_parcelas,valor_parcela,primeiro_vencimento,valor_contrato,taxa_percentual,ativo,motivo)
select c.id,1, greatest(1,least(240,coalesce(c.quantidade_parcelas,max(b.total_parcelas),1))),
 max(b.valor),min(b.data_vencimento),c.valor_contrato,c.taxa_administrativa_percentual,true,'migração do contrato original'
from public.clientes c join public.boletos b on b.cliente_id=c.id
where not exists(select 1 from public.ciclos_parcelamento cp where cp.cliente_id=c.id)
group by c.id
on conflict(cliente_id,versao) do nothing;
update public.boletos b set ciclo_parcelamento_id=cp.id
from public.ciclos_parcelamento cp
where cp.cliente_id=b.cliente_id and cp.versao=1 and b.ciclo_parcelamento_id is null;
-- Unicidade histórica substituída por unicidade de versão.
drop index if exists public.uniq_boleto_por_parcela;
create unique index if not exists uniq_boleto_cliente_ciclo_numero
 on public.boletos(cliente_id,ciclo_parcelamento_id,numero_parcela);
-- Associação automática para os fluxos legados que criam o primeiro plano
-- (inclusive o formulário de primeira venda). Novo ciclo é criado sob lock
-- da cliente, impedindo dois contratos originais concorrentes.
create or replace function public.atribuir_ciclo_boleto_na_criacao()
returns trigger language plpgsql set search_path=public as $$
declare
 v_ciclo uuid;
 v_dados public.clientes%rowtype;
begin
 if new.ciclo_parcelamento_id is not null then
   if not exists(select 1 from public.ciclos_parcelamento cp
     where cp.id=new.ciclo_parcelamento_id and cp.cliente_id=new.cliente_id and cp.ativo)
   then raise exception 'Ciclo do boleto inválido ou encerrado'; end if;
   return new;
 end if;
 select * into v_dados from public.clientes where id=new.cliente_id for update;
 if not found then raise exception 'Cliente não encontrada'; end if;
 select id into v_ciclo from public.ciclos_parcelamento
   where cliente_id=new.cliente_id and ativo;
 if v_ciclo is null then
   insert into public.ciclos_parcelamento(
     cliente_id,versao,total_parcelas,valor_parcela,primeiro_vencimento,
     valor_contrato,taxa_percentual,motivo
   ) values (
     new.cliente_id,1,new.total_parcelas,new.valor,new.data_vencimento,
     v_dados.valor_contrato,v_dados.taxa_administrativa_percentual,'geração inicial automática'
   ) returning id into v_ciclo;
 end if;
 new.ciclo_parcelamento_id:=v_ciclo;
 return new;
end;
$$;
drop trigger if exists trg_atribuir_ciclo_boleto_na_criacao on public.boletos;
create trigger trg_atribuir_ciclo_boleto_na_criacao
before insert on public.boletos for each row
execute function public.atribuir_ciclo_boleto_na_criacao();

-- Não permitir novos boletos sem ciclo depois de backfill.
-- Linhas preexistentes já foram associadas; checagem NOT VALID minimiza lock.
alter table public.boletos drop constraint if exists boletos_ciclo_obrigatorio_chk;
alter table public.boletos add constraint boletos_ciclo_obrigatorio_chk
 check(ciclo_parcelamento_id is not null) not valid;
-- Impede geração de ciclos com versões repetidas e reduz riscos
-- de quebra de histórico no primeiro deploy.
do $
begin
 if exists(select 1 from public.boletos b where b.ciclo_parcelamento_id is null) then
   raise exception 'Backfill financeiro incompleto: boletos sem ciclo';
 end if;
 if exists(
  select 1 from public.boletos b join public.ciclos_parcelamento cp on cp.id=b.ciclo_parcelamento_id
  where cp.cliente_id is distinct from b.cliente_id
 ) then
   raise exception 'Integridade de cliente/ciclo violada';
 end if;
end $;
-- Sem permissão de executar renegociação no navegador.
revoke all on public.ciclos_parcelamento from anon,authenticated;
grant select on public.ciclos_parcelamento to service_role;
-- Inibir atualizações financeiras de boleto de um ciclo encerrado, sem
-- impedir os estornos/reconciliações antigos: estes exigem fluxo segregado.
create or replace function public.bloquear_alteracao_boleto_historico()
returns trigger language plpgsql set search_path=public as $$
begin
 if exists(select 1 from public.ciclos_parcelamento cp where cp.id=old.ciclo_parcelamento_id and not cp.ativo) then
   if tg_op='DELETE' then raise exception 'Não é possível excluir parcelas do contrato histórico'; end if;
   -- Triggers legados podem atualizar updated_at mesmo em operações que
   -- não alteram os campos financeiros; a versão histórica é imutável.
   if to_jsonb(new) is distinct from to_jsonb(old) then
     raise exception 'Parcela do contrato anterior é imutável; faça conciliação em lançamento separado';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
drop trigger if exists trg_bloquear_alteracao_boleto_historico on public.boletos;
create trigger trg_bloquear_alteracao_boleto_historico
before update or delete on public.boletos for each row
execute function public.bloquear_alteracao_boleto_historico();

-- Percentual para revisão e elegibilidade: apenas parcela do contrato ativo.
create or replace function public.porcentagem_pagamento(p_cliente_id uuid)
returns numeric language sql stable set search_path=public as $$
 select coalesce(round(count(*) filter(where b.status='pago')::numeric
  / nullif(count(*)::numeric,0)*100,1),0)::numeric
 from public.boletos b
 join public.ciclos_parcelamento cp on cp.id=b.ciclo_parcelamento_id and cp.ativo
 where b.cliente_id=p_cliente_id;
$$;

create or replace function public.renegociar_parcelamento_cliente(
 p_cliente_id uuid,
 p_quantidade integer,
 p_valor_parcela numeric,
 p_primeiro_vencimento date,
 p_valor_contrato numeric,
 p_taxa_percentual numeric,
 p_usuario text,
 p_chave_idempotencia uuid
) returns setof public.boletos language plpgsql set search_path=public as $$
declare
 v_atual public.ciclos_parcelamento%rowtype;
 v_novo uuid;
 v_versao integer;
 v_pago numeric(14,2);
 v_qtd integer;
 v_mes date;
 v_vencimento date;
 v_i integer;
begin
 if p_quantidade is null or p_quantidade not between 1 and 240 then
   raise exception 'Número de parcelas do NOVO contrato deve estar entre 1 e 240';
 end if;
 if p_valor_parcela is null or p_valor_parcela <= 0 then
   raise exception 'O valor renegociado da parcela deve ser positivo';
 end if;
 if p_primeiro_vencimento is null then raise exception 'Informe o primeiro vencimento do novo contrato'; end if;
 if p_chave_idempotencia is null then raise exception 'Chave de idempotência obrigatória'; end if;
 -- Serializa operações da mesma cliente.
 perform 1 from public.clientes where id=p_cliente_id for update;
 if not found then raise exception 'Cliente não encontrada'; end if;
 select * into v_atual from public.ciclos_parcelamento
 where cliente_id=p_cliente_id and ativo for update;
 if not found then raise exception 'Contrato financeiro ativo não encontrado'; end if;
 -- Sob o lock da cliente, retry da mesma chave devolve o novo plano:
 -- não duplica contratos nem repete notificações / reconta pagamentos.
 if exists(select 1 from public.ciclos_parcelamento where cliente_id=p_cliente_id and motivo='renegociacao:'||p_chave_idempotencia::text) then
   return query
     select b.* from public.boletos b
     join public.ciclos_parcelamento cp on cp.id=b.ciclo_parcelamento_id
     where cp.cliente_id=p_cliente_id and cp.motivo='renegociacao:'||p_chave_idempotencia::text
     order by b.numero_parcela;
   return;
 end if;
 -- Em conferência, pagamentos parciais e vinculações externas sem baixa
 -- exigem conciliação antes de encerrar as obrigações do ciclo anterior.
 if exists(select 1 from public.boletos b
   where b.ciclo_parcelamento_id=v_atual.id and b.status='pendente_confirmacao') then
   raise exception 'Existem comprovantes em conferência; regularize antes de renegociar';
 end if;
 if exists(select 1 from public.conta_azul_vinculos z
   join public.boletos b on b.id=z.boleto_id
   where b.ciclo_parcelamento_id=v_atual.id and b.status<>'pago' and z.estado<>'desvinculado') then
   raise exception 'Há parcelas em aberto vinculadas à Conta Azul; concilie antes da renegociação';
 end if;
 if exists(select 1 from public.financeiro_recebimentos r join public.boletos b on b.id=r.boleto_id
   where b.ciclo_parcelamento_id=v_atual.id and b.status<>'pago') then
   raise exception 'Há recebimentos parciais não conciliados; regularize antes de renegociar';
 end if;
 -- Crédito apenas informativo: o operador informa a parcela FINAL já abatida.
 -- Não subtrair novamente este valor da parcela informada.
 select coalesce(sum(coalesce(r.valor_confirmado,b.valor_recebido,b.valor)),0)::numeric(14,2)
   into v_pago from public.boletos b
   left join lateral (
     select sum(fr.valor_recebido) as valor_confirmado
     from public.financeiro_recebimentos fr
     where fr.boleto_id=b.id and fr.status_validacao='validado'
   ) r on true
   where b.ciclo_parcelamento_id=v_atual.id and b.status='pago';
 v_versao:=v_atual.versao+1;
 v_novo:=gen_random_uuid();
 update public.ciclos_parcelamento set ativo=false,encerrado_em=now()
 where id=v_atual.id;
 insert into public.ciclos_parcelamento(
   id,cliente_id,versao,ativo,total_parcelas,valor_parcela,
   primeiro_vencimento,valor_contrato,taxa_percentual,
   credito_anterior_informativo,autor,motivo
 ) values (
   v_novo,p_cliente_id,v_versao,true,p_quantidade,round(p_valor_parcela,2),
   p_primeiro_vencimento,p_valor_contrato,p_taxa_percentual,v_pago,p_usuario,
   'renegociacao:'||p_chave_idempotencia::text
 );
 update public.ciclos_parcelamento set substituido_por=v_novo where id=v_atual.id;
 for v_i in 1..p_quantidade loop
   v_mes:=(date_trunc('month',p_primeiro_vencimento::timestamp)+make_interval(months=>v_i-1))::date;
   v_vencimento:=make_date(extract(year from v_mes)::int,
     extract(month from v_mes)::int,
     least(extract(day from p_primeiro_vencimento)::int,
       extract(day from ((v_mes+interval '1 month')::date-1))::int));
   insert into public.boletos(cliente_id,ciclo_parcelamento_id,numero_parcela,total_parcelas,valor,data_vencimento,status)
   values(p_cliente_id,v_novo,v_i,p_quantidade,round(p_valor_parcela,2),v_vencimento,'nao_pago');
 end loop;
 update public.clientes set quantidade_parcelas=p_quantidade,
 valor_parcela_plano=round(p_valor_parcela,2),
 valor_contrato=coalesce(p_valor_contrato,valor_contrato),
 taxa_administrativa_percentual=coalesce(p_taxa_percentual,taxa_administrativa_percentual)
 where id=p_cliente_id;
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes)
 values(coalesce(nullif(p_usuario,''),'sistema'),'renegociou_contrato_financeiro','clientes',p_cliente_id,
 jsonb_build_object('versao_anterior',v_atual.versao,'nova_versao',v_versao,
 'novo_total',p_quantidade,'valor_parcela_ja_abatido',p_valor_parcela,
 'credito_historico_informativo',v_pago,'ciclo_anterior',v_atual.id,'ciclo_novo',v_novo));
 return query select b.* from public.boletos b
 where b.ciclo_parcelamento_id=v_novo order by b.numero_parcela;
end;
$$;
revoke all on function public.renegociar_parcelamento_cliente(uuid,integer,numeric,date,numeric,numeric,text,uuid)
 from public,anon,authenticated;
grant execute on function public.renegociar_parcelamento_cliente(uuid,integer,numeric,date,numeric,numeric,text,uuid)
 to service_role;
