-- O revoke anterior visou anon/authenticated diretamente, mas o EXECUTE
-- default do Postgres é concedido a PUBLIC (que anon/authenticated herdam).
-- Revoga de PUBLIC e concede explicitamente a service_role, que é quem
-- realmente deve chamar essas duas funções (fluxo do Worker).
revoke execute on function public.gerar_comissao_sdr_comparecimento(uuid, uuid) from public;
revoke execute on function public.rls_auto_enable() from public;
grant execute on function public.gerar_comissao_sdr_comparecimento(uuid, uuid) to service_role;
grant execute on function public.rls_auto_enable() to service_role;
