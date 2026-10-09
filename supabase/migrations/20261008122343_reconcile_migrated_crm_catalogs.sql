-- Evita que um espelho vazio migrado seja tratado como uma cópia completa do CRM.
-- Não liga importação e não altera clientes ou vendas. Depende do checkpoint operacional.
insert into sra_internal.operational_checkpoints(task_key,snapshot)
select 'crm_safety_20261008_stale_catalogs',jsonb_build_object('catalogos',(select jsonb_agg(to_jsonb(c)) from public.integracao_catalogos c where provedor='rd_station' and chave in ('crm_contagens','crm_espelho_contatos_carga','crm_origem_resolucao')))
on conflict(task_key) do nothing;
update public.integracao_catalogos set dados=jsonb_set(
dados||jsonb_build_object('modo','incremental','ultimaCompletaEm',null,'concluidaEm','1970-01-01T00:00:00.000Z'),
'{espelho}',coalesce(dados->'espelho','{}'::jsonb)||jsonb_build_object('concluidoEm',null,'negociacoes',0,'contatos',0,'erro','Espelho migrado vazio: contagens históricas não comprovam a carga do banco novo. Validação limitada não representa uma carga completa.')),
erro='ESPELHO_MIGRADO_INCOMPLETO',erro_em=now()
where provedor='rd_station' and chave='crm_contagens'
and not exists(select 1 from public.crm_rd_negociacoes);
update public.integracao_catalogos set dados=dados||jsonb_build_object('concluidaEm',null,'desde',null,'pagina',1,'noLimite','[]'::jsonb,'lidos',0,'semFiltroData',false,'semOrdem',false,'incompleta',false,'iniciadaEm',now()),
erro='ESPELHO_MIGRADO_INCOMPLETO',erro_em=now()
where provedor='rd_station' and chave='crm_espelho_contatos_carga'
and not exists(select 1 from public.crm_rd_contatos);
