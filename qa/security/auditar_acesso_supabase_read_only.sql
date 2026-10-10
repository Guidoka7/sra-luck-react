-- Auditoria de segurança Sra. Luck: somente SELECT em metadados PostgreSQL.
-- Executar no Supabase correto (projeto produção xkoewdrblitvzxqpnvfk).
-- NÃO lê linhas de clientes, CPF, tokens, hashes de senha, credenciais ou Storage.
-- NÃO concede/revoga permissões, NÃO altera RLS nem autenticação.
-- Colunas agregadas servem de baseline; o inventário completo deve passar
-- também por auditoria das operações/API e das políticas de Storage.

with tabelas as (
  select c.oid,c.relname,c.relrowsecurity rls,
    has_table_privilege('anon',c.oid,'SELECT') anon_select,
    has_table_privilege('authenticated',c.oid,'SELECT') authenticated_select,
    has_table_privilege('anon',c.oid,'UPDATE') anon_update,
    has_table_privilege('authenticated',c.oid,'UPDATE') authenticated_update,
    exists(select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname) has_policy
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
), funcoes as (
  select p.oid,n.nspname,p.prosecdef,
    has_function_privilege('anon',p.oid,'EXECUTE') anon_execute,
    has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated_execute
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in('public','sra_internal') and p.prosecdef
), visoes as (
  select c.oid,c.relname,
    coalesce(c.reloptions::text,'') like '%security_invoker=true%' invoker,
    has_table_privilege('anon',c.oid,'SELECT') anon_select,
    has_table_privilege('authenticated',c.oid,'SELECT') authenticated_select
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('v','m')
)
select jsonb_build_object(
 'capturado_em',now(),
 'tabelas_public',(select count(*) from tabelas),
 'tabelas_sem_rls',(select count(*) from tabelas where not rls),
 'tabelas_publicas_sem_rls',(select count(*) from tabelas where not rls and (anon_select or authenticated_select)),
 'tabelas_atualizaveis_sem_rls',(select count(*) from tabelas where not rls and (anon_update or authenticated_update)),
 'tabelas_com_rls_sem_policy',(select count(*) from tabelas where rls and not has_policy),
 'tabelas_com_rls_e_select_direto',(select count(*) from tabelas where rls and (anon_select or authenticated_select)),
 'funcoes_privilegiadas',(select count(*) from funcoes),
 'funcoes_privilegiadas_acessiveis_publico',(select count(*) from funcoes where anon_execute or authenticated_execute),
 'visoes_publicas',(select count(*) from visoes),
 'visoes_acessiveis_sem_invoker',(select count(*) from visoes where (anon_select or authenticated_select) and not invoker),
 'buckets_storage',(select count(*) from storage.buckets),
 'buckets_publicos',(select count(*) from storage.buckets where public),
 'policies_storage_objects',(select count(*) from pg_policies where schemaname='storage' and tablename='objects')
) as supabase_security_audit;
