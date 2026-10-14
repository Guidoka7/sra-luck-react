-- Executar apenas no schema QA isolado. A transação é integralmente revertida.
begin;
do $$
declare c uuid:=gen_random_uuid();p jsonb;r jsonb;r2 jsonb;k uuid:=gen_random_uuid();q uuid;total numeric;n integer;blocked boolean;
begin
 insert into qa_ciclos_20261014.clientes(id,nome_completo,cpf,data_nascimento,valor_contrato,taxa_administrativa_percentual,quantidade_parcelas)
 values(c,'QA RENEGOCIACAO','52998224725','1990-01-01',20000,77,64);
 insert into qa_ciclos_20261014.boletos(cliente_id,numero_parcela,total_parcelas,valor,status,data_vencimento)
 select c,i,64,case when i=1 then 706.66 when i<=4 then 883.33 else 609.24 end,case when i<=4 then 'pago'::public.status_boleto else 'nao_pago'::public.status_boleto end,'2026-08-31' from generate_series(1,64)i;
 insert into qa_ciclos_20261014.financeiro_recebimentos(boleto_id,cliente_id,valor_original,valor_recebido,data_pagamento,forma_pagamento,status_validacao,criado_por,origem,validado_por,validado_em,idempotency_key)
 select id,c,valor,valor,'2026-08-01','pix','validado','qa','manual','qa',now(),gen_random_uuid()::text from qa_ciclos_20261014.boletos where cliente_id=c and status='pago';
 p:=qa_ciclos_20261014.previa_renegociacao_cliente(c,60,20000,77,'2026-08-31');
 if (p->>'creditoAnterior')::numeric<>3356.65 or (p->>'saldo')::numeric<>32043.35 then raise exception 'Crédito ou saldo incorreto: %',p;end if;
 r:=qa_ciclos_20261014.renegociar_plano_financeiro_v3(c,60,20000,77,'2026-08-31',k,p->>'assinatura','qa');
 select count(*),sum(valor) into n,total from qa_ciclos_20261014.boletos_ativas where cliente_id=c;
 if n<>60 or total<>32043.35 then raise exception 'Novo ciclo incorreto: % / %',n,total;end if;
 if (select count(*) from qa_ciclos_20261014.boletos_historico where cliente_id=c)<>64 then raise exception 'Histórico alterado';end if;
 if (select count(*) from qa_ciclos_20261014.boletos_historico where cliente_id=c and status='pago')<>4 then raise exception 'Pagamentos antigos perdidos';end if;
 if not exists(select 1 from qa_ciclos_20261014.boletos_ativas where cliente_id=c and numero_parcela=2 and data_vencimento='2026-09-30') or not exists(select 1 from qa_ciclos_20261014.boletos_ativas where cliente_id=c and numero_parcela=3 and data_vencimento='2026-10-31') then raise exception 'Datas 30/31 incorretas';end if;
 r2:=qa_ciclos_20261014.renegociar_plano_financeiro_v3(c,60,20000,77,'2026-08-31',k,p->>'assinatura','qa');
 if r2<>r or (select count(*) from qa_ciclos_20261014.boletos where cliente_id=c)<>124 then raise exception 'Idempotência falhou';end if;
 blocked:=false;
 begin update qa_ciclos_20261014.boletos set valor=1 where cliente_id=c and arquivada; exception when others then blocked:=true;end;
 if not blocked then raise exception 'Histórico não protegido';end if;
 select id into q from qa_ciclos_20261014.boletos_ativas where cliente_id=c order by numero_parcela limit 1;
 update qa_ciclos_20261014.boletos set status='pendente_confirmacao' where id=q;
 blocked:=false;
 begin perform qa_ciclos_20261014.previa_renegociacao_cliente(c,12,20000,77,'2026-10-31');exception when others then blocked:=true;end;
 if not blocked then raise exception 'Conferência não bloqueou';end if;
 update qa_ciclos_20261014.boletos set status='nao_pago' where id=q;
 p:=qa_ciclos_20261014.previa_renegociacao_cliente(c,12,20000,77,'2026-10-31');
 update qa_ciclos_20261014.boletos set valor=valor+1 where id=q;
 blocked:=false;
 begin perform qa_ciclos_20261014.renegociar_plano_financeiro_v3(c,12,20000,77,'2026-10-31',gen_random_uuid(),p->>'assinatura','qa');exception when others then blocked:=true;end;
 if not blocked then raise exception 'Prévia obsoleta aceita';end if;
 if (select count(*) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>60 then raise exception 'Falha não revertida';end if;
 blocked:=false;
 begin update qa_ciclos_20261014.financeiro_recebimentos set status_validacao='rejeitado' where cliente_id=c;exception when others then blocked:=true;end;
 if not blocked then raise exception 'Crédito histórico pode ser estornado';end if;
 update qa_ciclos_20261014.boletos set valor=valor-1 where id=q;
 perform qa_ciclos_20261014.reagendar_ciclo_financeiro(c,'2026-10-31','qa');
 if (select sum(valor) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>32043.35 then raise exception 'Reagendamento alterou os centavos';end if;
 if qa_ciclos_20261014.porcentagem_pagamento(c)<>0 then raise exception 'Percentual mistura os ciclos';end if;
 update qa_ciclos_20261014.boletos set external_charge_id='qa-external' where id=q;
 blocked:=false;
 begin perform qa_ciclos_20261014.previa_renegociacao_cliente(c,12,20000,77,'2026-10-31');exception when others then blocked:=true;end;
 if not blocked then raise exception 'Cobrança externa pode ser duplicada';end if;
 update qa_ciclos_20261014.boletos set external_charge_id=null,status='pago',data_pagamento='2026-10-14' where id=q;
 insert into qa_ciclos_20261014.financeiro_recebimentos(boleto_id,cliente_id,valor_original,valor_recebido,data_pagamento,forma_pagamento,status_validacao,criado_por,origem,validado_por,validado_em,idempotency_key)
 select id,c,valor,valor,'2026-10-14','pix','validado','qa','manual','qa',now(),gen_random_uuid()::text from qa_ciclos_20261014.boletos where id=q;
 p:=qa_ciclos_20261014.previa_renegociacao_cliente(c,12,20000,77,'2026-10-31');
 if (p->>'creditoAnterior')::numeric<>3890.71 then raise exception 'Crédito repetido ou novo pagamento ignorado: %',p;end if;
 r:=qa_ciclos_20261014.renegociar_plano_financeiro_v3(c,12,20000,77,'2026-10-31',gen_random_uuid(),p->>'assinatura','qa');
 if (select count(*) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>12 or (select sum(valor) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>31509.29 then raise exception 'Segunda renegociação incorreta';end if;
 if (select count(*) from qa_ciclos_20261014.boletos_historico where cliente_id=c and status='pago')<>5 then raise exception 'Segundo histórico perdido';end if;
 p:=qa_ciclos_20261014.loadtest_finance_summary('2026-01-01','2032-12-31','2026-10-14');
 if (p->'kpis'->>'aReceber')::numeric<>31509.29 or (p->'kpis'->>'recebido')::numeric<>3890.71 then raise exception 'Relatórios duplicam cobrança ou perdem recebimento: %',p;end if;
end $$;
rollback;
