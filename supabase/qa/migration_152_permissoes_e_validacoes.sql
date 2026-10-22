-- QA da migration 152: executar SOMENTE em banco de testes após 151 e 152.
-- Rejeição de parâmetros e permissão: não cria nenhuma assinatura.
begin;
set local statement_timeout='20s';
do $qa$
declare
  v_rpc regprocedure := to_regprocedure('public.agenda_registrar_assinatura_historica(uuid,date,text,date,text,text)');
begin
  if v_rpc is null then raise exception 'QA_152: RPC nao instalada'; end if;
  if has_function_privilege('anon', v_rpc, 'EXECUTE')
     or has_function_privilege('authenticated',v_rpc,'EXECUTE')
  then raise exception 'QA_152: RPC exposta a clientes'; end if;
  if not has_function_privilege('service_role',v_rpc,'EXECUTE')
  then raise exception 'QA_152: service_role sem permissao'; end if;

  begin
    perform public.agenda_registrar_assinatura_historica(
      null, current_date + interval '1 day', '09:00', current_date + interval '4 day',
      'Documento verificado QA', 'admin:qa'
    );
    raise exception 'QA_152_FALHOU: aceitou data futura';
  exception when others then
    if sqlerrm <> 'DATA_HISTORICA_INVALIDA' then raise; end if;
  end;
  begin
    perform public.agenda_registrar_assinatura_historica(
      null, current_date - interval '1 day', '14:00', current_date + interval '4 day',
      'Documento verificado QA', 'admin:qa'
    );
    raise exception 'QA_152_FALHOU: aceitou hora vespertina';
  exception when others then
    if sqlerrm <> 'DATA_HISTORICA_INVALIDA' then raise; end if;
  end;
  raise notice 'QA_152_PERMISSOES_VALIDACAO_OK: testar ainda os fluxos com cliente sintetico, previsao e a auditoria';
end;
$qa$;
rollback;
