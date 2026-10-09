-- Mapping-version guard; pause takes effect before applying an in-flight result.
create or replace function public.crm_salvar_etapa_atribuicao(p_venda_id uuid,p_lease uuid,p_versao integer,p_cursor jsonb,p_resultado jsonb default null,p_erro text default null,p_espera_segundos integer default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j public.crm_atribuicoes; v public.novas_vendas; r jsonb; s text; f text; c text; mudou boolean=false; antes jsonb; ed jsonb; bloqueio boolean=false;
begin
 -- Same lock order as the enqueue and manual edit paths.
 select * into v from public.novas_vendas where id=p_venda_id for update;
 select * into j from public.crm_atribuicoes where venda_id=p_venda_id for update;
 if not found or j.lease is distinct from p_lease or j.lease_ate<now() or j.versao<>p_versao then raise exception 'ATRIBUICAO_LEASE_CONFLICT'; end if;
 if pg_column_size(p_cursor)>2000000 or pg_column_size(p_resultado)>1000000 then raise exception 'ATRIBUICAO_SIZE_LIMIT'; end if;
 r=p_resultado;
 if r is not null and (
   not (p_cursor#>>'{config,versao}') ~ '^[0-9]+$'
   or coalesce((p_cursor#>>'{config,versao}')::integer,-1) is distinct from (select versao from public.integracoes_config where provedor='rd_station' and funcao='importacao')
 ) then
  r=r||jsonb_build_object('situacao','ambigua','motivo','O mapeamento mudou ou está indisponível. Solicite nova conferência com a configuração atual.','selecionada',null);
 end if;
 s=case when p_erro is not null and j.tentativas>=4 then 'falha_tecnica' else 'investigando' end;
 if r is not null then
  s=r->>'situacao';
  if s not in ('confirmada','parcial','ambigua','nao_localizada') then raise exception 'ATRIBUICAO_RESULT_INVALID'; end if;
  antes=jsonb_build_object('fonte',v.origem_venda,'campanha',v.campanha_local);
  if (p_cursor ? 'local' and jsonb_build_object('cpf',v.cpf,'telefone',v.telefone,'email',v.email) is distinct from (p_cursor->'local')) or v.cliente_id is not null or v.status<>'aguardando_cadastro' or v.rd_station_id is distinct from (p_cursor->>'dealId') or v.rd_updated_at is distinct from nullif(p_cursor->>'rdUpdatedAt','')::timestamptz then
   s='ambigua'; r=r||jsonb_build_object('situacao',s,'motivo','Cadastro ou snapshot mudou durante a investigação. Solicite nova conferência.','selecionada',null);
  end if;
  f=nullif(trim(r#>>'{selecionada,fonte}'),''); c=nullif(trim(r#>>'{selecionada,campanha}'),'');
  if s in ('confirmada','parcial') and (select aplicar and ativo from public.crm_atribuicao_controle where id) then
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
