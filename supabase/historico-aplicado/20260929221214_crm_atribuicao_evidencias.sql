-- Attribution worker: durable queue, server-only evidence, atomic field/audit publication.
alter table public.novas_vendas add column if not exists origem_atribuicao jsonb;
create table public.crm_atribuicao_controle (
 id boolean primary key default true check(id), ativo boolean not null default false, aplicar boolean not null default false
);
insert into public.crm_atribuicao_controle(id) values(true);
alter table public.crm_atribuicao_controle enable row level security;
revoke all on public.crm_atribuicao_controle from public,anon,authenticated;
grant all on public.crm_atribuicao_controle to service_role;
create table public.crm_atribuicoes (
 venda_id uuid primary key references public.novas_vendas(id) on delete cascade,
 execucao_id uuid not null default gen_random_uuid(),
 estado text not null default 'pendente' check (estado in ('pendente','investigando','confirmada','parcial','ambigua','nao_localizada','falha_tecnica')),
 cursor jsonb not null default '{}', resultado jsonb, erro text,
 tentativas integer not null default 0, versao integer not null default 0,
 lease uuid, lease_ate timestamptz, proxima_tentativa timestamptz not null default now(),
 solicitado_por text not null default 'sistema:sincronizacao', atualizado_em timestamptz not null default now()
);
create index crm_atribuicoes_fila on public.crm_atribuicoes(proxima_tentativa,atualizado_em) where estado in ('pendente','investigando');
create table public.crm_atribuicao_historico (
 id uuid primary key default gen_random_uuid(), venda_id uuid not null references public.novas_vendas(id) on delete cascade,
 execucao_id uuid not null unique, ator text not null, resultado jsonb not null,
 antes jsonb not null, depois jsonb not null, criado_em timestamptz not null default now()
);
alter table public.crm_atribuicoes enable row level security;
alter table public.crm_atribuicao_historico enable row level security;
revoke all on public.crm_atribuicoes,public.crm_atribuicao_historico from public,anon,authenticated;
grant all on public.crm_atribuicoes,public.crm_atribuicao_historico to service_role;

create function public.crm_solicitar_atribuicao(p_venda_id uuid,p_ator text default 'sistema:sincronizacao') returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v public.novas_vendas; j public.crm_atribuicoes;
begin
 select * into v from public.novas_vendas where id=p_venda_id for update;
 if not found or v.rd_station_id is null or v.cliente_id is not null or v.status <> 'aguardando_cadastro' then raise exception 'ATRIBUICAO_VENDA_INVALIDA'; end if;
 select * into j from public.crm_atribuicoes where venda_id=p_venda_id for update;
 if found and j.estado in ('pendente','investigando') then return jsonb_build_object('execucaoId',j.execucao_id,'estado',j.estado); end if;
 insert into public.crm_atribuicoes(venda_id,solicitado_por) values(p_venda_id,p_ator)
 on conflict(venda_id) do update set execucao_id=gen_random_uuid(),estado='pendente',cursor='{}',resultado=null,erro=null,tentativas=0,versao=0,lease=null,lease_ate=null,proxima_tentativa=now(),solicitado_por=p_ator,atualizado_em=now();
 update public.novas_vendas set origem_atribuicao=jsonb_build_object('situacao','pendente') where id=p_venda_id;
 return jsonb_build_object('estado','pendente');
end $$;

create function public.crm_enfileirar_atribuicao() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.rd_station_id is not null and new.cliente_id is null and new.status='aguardando_cadastro' then
  if TG_OP='INSERT' then perform public.crm_solicitar_atribuicao(new.id);
  elsif new.rd_station_id is distinct from old.rd_station_id or new.rd_updated_at is distinct from old.rd_updated_at then perform public.crm_solicitar_atribuicao(new.id);
  end if;
 end if;
 return new;
end $$;
create trigger crm_atribuicao_nova_venda after insert or update of rd_station_id,rd_updated_at on public.novas_vendas for each row execute function public.crm_enfileirar_atribuicao();

create function public.crm_claim_atribuicao(p_lease uuid,p_venda_id uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j public.crm_atribuicoes;
begin
 -- One worker across instances; import calls already have their own separate lease.
 perform pg_advisory_xact_lock(1946284);
 if exists(select 1 from public.crm_atribuicoes where lease_ate>now()) then return null; end if;
 select * into j from public.crm_atribuicoes where estado in ('pendente','investigando') and proxima_tentativa<=now()
 and (p_venda_id is null or venda_id=p_venda_id) order by case when estado='investigando' then 0 else 1 end,atualizado_em for update skip locked limit 1;
 if not found then return null; end if;
 update public.crm_atribuicoes set lease=p_lease,lease_ate=now()+interval '90 seconds',estado='investigando' where venda_id=j.venda_id;
 return to_jsonb(j);
end $$;

create function public.crm_salvar_etapa_atribuicao(p_venda_id uuid,p_lease uuid,p_versao integer,p_cursor jsonb,p_resultado jsonb default null,p_erro text default null,p_espera_segundos integer default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j public.crm_atribuicoes; v public.novas_vendas; r jsonb; s text; f text; c text; mudou boolean=false; antes jsonb; ed jsonb; bloqueio boolean=false;
begin
 -- Same lock order as the enqueue and manual edit paths.
 select * into v from public.novas_vendas where id=p_venda_id for update;
 select * into j from public.crm_atribuicoes where venda_id=p_venda_id for update;
 if not found or j.lease is distinct from p_lease or j.lease_ate<now() or j.versao<>p_versao then raise exception 'ATRIBUICAO_LEASE_CONFLICT'; end if;
 if pg_column_size(p_cursor)>2000000 or pg_column_size(p_resultado)>1000000 then raise exception 'ATRIBUICAO_SIZE_LIMIT'; end if;
 r=p_resultado;
 s=case when p_erro is not null and j.tentativas>=4 then 'falha_tecnica' else 'investigando' end;
 if r is not null then
  s=r->>'situacao';
  if s not in ('confirmada','parcial','ambigua','nao_localizada') then raise exception 'ATRIBUICAO_RESULT_INVALID'; end if;
  antes=jsonb_build_object('fonte',v.origem_venda,'campanha',v.campanha_local);
  if (p_cursor ? 'local' and jsonb_build_object('cpf',v.cpf,'telefone',v.telefone,'email',v.email) is distinct from (p_cursor->'local')) or v.cliente_id is not null or v.status<>'aguardando_cadastro' or v.rd_station_id is distinct from (p_cursor->>'dealId') or v.rd_updated_at is distinct from nullif(p_cursor->>'rdUpdatedAt','')::timestamptz then
   s='ambigua'; r=r||jsonb_build_object('situacao',s,'motivo','Cadastro ou snapshot mudou durante a investigação. Solicite nova conferência.','selecionada',null);
  end if;
  f=nullif(trim(r#>>'{selecionada,fonte}'),''); c=nullif(trim(r#>>'{selecionada,campanha}'),'');
  if s in ('confirmada','parcial') and (select aplicar from public.crm_atribuicao_controle where id) then
   -- A previously populated field can only accompany the SAME evidenced pair.
   bloqueio=(nullif(trim(v.origem_venda),'') is not null and v.origem_venda is distinct from f)
     or (nullif(trim(v.campanha_local),'') is not null and v.campanha_local is distinct from c);
   select coalesce(jsonb_agg(detalhes->'campos'),'[]') into ed from public.logs_alteracoes where entidade_id=p_venda_id::text and acao='editou_venda_local_sem_sync_rd';
   if bloqueio then
    s='ambigua'; r=r||jsonb_build_object('situacao',s,'motivo','A evidência difere dos campos atuais. Valores existentes preservados para conferência.');
   else
    if f is not null and nullif(trim(v.origem_venda),'') is null and not jsonb_path_exists(ed,'$[*][*] ? (@ == "origem_venda")') then v.origem_venda=f; mudou=true; end if;
    if c is not null and nullif(trim(v.campanha_local),'') is null and not jsonb_path_exists(ed,'$[*][*] ? (@ == "campanha_local")') then v.campanha_local=c; mudou=true; end if;
   end if;
  end if;
  r=r||jsonb_build_object('aplicado',mudou,'modo',case when (select aplicar from public.crm_atribuicao_controle where id) then 'aplicacao' else 'somente_conferencia' end,'execucaoId',j.execucao_id);
  insert into public.crm_atribuicao_historico(venda_id,execucao_id,ator,resultado,antes,depois)
   values(p_venda_id,j.execucao_id,j.solicitado_por,r,antes,jsonb_build_object('fonte',v.origem_venda,'campanha',v.campanha_local));
  update public.novas_vendas set origem_venda=v.origem_venda,campanha_local=v.campanha_local,
   origem_atribuicao=jsonb_build_object('situacao',s,'canal',case when s in ('confirmada','parcial') then r#>>'{selecionada,canal}' else null end,'checadoEm',r->>'checadoEm','execucaoId',j.execucao_id),updated_at=case when mudou then now() else updated_at end where id=p_venda_id;
 else
  update public.novas_vendas set origem_atribuicao=jsonb_build_object('situacao',s,'erro',p_erro) where id=p_venda_id;
 end if;
 update public.crm_atribuicoes set estado=s,cursor=case when r is null then p_cursor else '{}'::jsonb end,resultado=r,erro=p_erro,
 tentativas=case when p_erro is not null then tentativas+1 else 0 end,versao=versao+1,lease=null,lease_ate=null,
 proxima_tentativa=now()+case when p_erro is null then interval '0 seconds' else greatest(least(interval '1 hour',interval '30 seconds'*power(2,j.tentativas)),interval '1 second'*least(86400,greatest(0,coalesce(p_espera_segundos,0)))) end,atualizado_em=now() where venda_id=p_venda_id;
 return jsonb_build_object('estado',s,'aplicado',mudou);
end $$;

create function public.crm_editar_venda_local(p_venda_id uuid,p_patch jsonb,p_ator text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v public.novas_vendas; campos text[];
begin
 select array_agg(k) into campos from jsonb_object_keys(p_patch) k;
 if campos is null or not campos <@ array['nome_completo','telefone','email','campanha_local','origem_venda','vendedora_responsavel','tipo_venda','valor_contrato','quantidade_parcelas'] then raise exception 'VENDA_PATCH_INVALID'; end if;
 select * into v from public.novas_vendas where id=p_venda_id for update;
 if not found then return null; end if;
 v=jsonb_populate_record(v,p_patch);
 update public.novas_vendas set nome_completo=v.nome_completo,telefone=v.telefone,email=v.email,campanha_local=v.campanha_local,origem_venda=v.origem_venda,vendedora_responsavel=v.vendedora_responsavel,tipo_venda=v.tipo_venda,valor_contrato=v.valor_contrato,quantidade_parcelas=v.quantidade_parcelas,updated_at=now() where id=p_venda_id returning * into v;
 insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_ator,'editou_venda_local_sem_sync_rd','novas_vendas',p_venda_id::text,jsonb_build_object('campos',campos,'escritaNoRd',false));
 return to_jsonb(v);
end $$;

revoke all on function public.crm_solicitar_atribuicao(uuid,text),public.crm_enfileirar_atribuicao(),public.crm_claim_atribuicao(uuid,uuid),public.crm_salvar_etapa_atribuicao(uuid,uuid,integer,jsonb,jsonb,text,integer),public.crm_editar_venda_local(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.crm_solicitar_atribuicao(uuid,text),public.crm_enfileirar_atribuicao(),public.crm_claim_atribuicao(uuid,uuid),public.crm_salvar_etapa_atribuicao(uuid,uuid,integer,jsonb,jsonb,text,integer),public.crm_editar_venda_local(uuid,jsonb,text) to service_role;
-- Historical backfill is explicitly enqueued after deployment/sample validation, not by this DDL.

create function public.crm_controle_atribuicao(p_acao text,p_ator text,p_ativo boolean default null,p_aplicar boolean default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare n integer=0; r jsonb;
begin
 if p_acao='config' then
  if p_ativo is null or p_aplicar is null then raise exception 'ATRIBUICAO_CONFIG_INVALID'; end if;
  update public.crm_atribuicao_controle set ativo=p_ativo,aplicar=p_aplicar where id;
 elsif p_acao='lote' then
  -- Bound each request; previously investigated records require explicit individual retry.
  insert into public.crm_atribuicoes(venda_id,solicitado_por)
   select v.id,p_ator from public.novas_vendas v where v.rd_station_id is not null and v.cliente_id is null and v.status='aguardando_cadastro'
   and (nullif(trim(v.origem_venda),'') is null or nullif(trim(v.campanha_local),'') is null)
   and not exists(select 1 from public.crm_atribuicoes j where j.venda_id=v.id)
   order by v.created_at limit 100 on conflict do nothing;
  get diagnostics n=row_count;
 elsif p_acao<>'status' then raise exception 'ATRIBUICAO_ACTION_INVALID';
 end if;
 if p_acao<>'status' then insert into public.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values(p_ator,'controlou_atribuicao_crm','integracoes','rd_station',jsonb_build_object('acao',p_acao,'ativo',p_ativo,'aplicar',p_aplicar,'enfileiradas',n)); end if;
 select jsonb_build_object('controle',(select to_jsonb(c)-'id' from public.crm_atribuicao_controle c where id),
  'estados',(select coalesce(jsonb_object_agg(estado,total),'{}') from (select estado,count(*) total from public.crm_atribuicoes group by estado) x),
  'enfileiradas',n,
  'recentes',(select coalesce(jsonb_agg(x),'[]') from (select venda_id,estado,erro,atualizado_em from public.crm_atribuicoes order by atualizado_em desc limit 30) x)) into r;
 return r;
end $$;
revoke all on function public.crm_controle_atribuicao(text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.crm_controle_atribuicao(text,text,boolean,boolean) to service_role;
