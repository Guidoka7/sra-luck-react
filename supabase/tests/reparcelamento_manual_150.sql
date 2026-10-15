begin;
do $$
declare c uuid:=gen_random_uuid();p jsonb;r jsonb;k uuid:=gen_random_uuid();orig jsonb;blocked boolean;f jsonb;
begin
 insert into qa_ciclos_20261014.clientes(id,nome_completo,cpf,data_nascimento,valor_contrato,taxa_administrativa_percentual,quantidade_parcelas,percentual_minimo_agendar) values(c,'QA PLANO MANUAL','52998224725','1990-01-01',20000,59,36,60);
 insert into qa_ciclos_20261014.boletos(cliente_id,numero_parcela,total_parcelas,valor,status,data_vencimento,data_pagamento)
 select c,i,36,case when i=1 then 706.66 else 883.33 end,case when i<=4 then 'pago'::public.status_boleto else 'nao_pago'::public.status_boleto end,('2025-12-30'::date+(i-1)*interval '1 month')::date,case when i<=4 then '2026-01-01'::date else null end from generate_series(1,36)i;
 insert into qa_ciclos_20261014.financeiro_recebimentos(boleto_id,cliente_id,valor_original,valor_recebido,data_pagamento,forma_pagamento,status_validacao,criado_por,origem,validado_por,validado_em,idempotency_key)
 select id,c,valor,valor,'2026-01-01','pix','validado','qa','manual','qa',now(),gen_random_uuid()::text from qa_ciclos_20261014.boletos where cliente_id=c and status='pago';
 insert into qa_ciclos_20261014.logs_alteracoes(usuario,acao,entidade,entidade_id,detalhes) values('qa','criou_plano_financeiro','clientes',c,'{"carta_credito":20000,"quantidade_parcelas":36,"valor_parcela":883.33,"primeiro_vencimento":"2025-12-30"}');
 f:='[{"quantidade":60,"valor":609.24}]';
 p:=qa_ciclos_20261014.previa_reparcelamento_manual(c,60,20000,'2026-08-30',f,null);
 if (p->>'totalPlano')::numeric<>36554.40 or p ? 'creditoAnterior' then raise exception 'Pagamento anterior descontado automaticamente: %',p;end if;
 r:=qa_ciclos_20261014.salvar_reparcelamento_manual(c,60,20000,'2026-08-30',f,null,k,p->>'assinatura','qa');
 if (select count(*) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>60 or exists(select 1 from qa_ciclos_20261014.boletos_ativas where cliente_id=c and valor<>609.24) then raise exception 'Novo valor ou quantidade alterados';end if;
 if (select sum(valor) from qa_ciclos_20261014.boletos_historico where cliente_id=c and status='pago')<>3356.65 or (select count(*) from qa_ciclos_20261014.financeiro_recebimentos where cliente_id=c and status_validacao='validado')<>4 then raise exception 'Pagamento anterior perdido';end if;
 orig:=qa_ciclos_20261014.financeiro_plano_original(c);
 if (orig->>'quantidade')::integer<>36 or (orig->>'valorParcela')::numeric<>883.33 or orig->>'inicio'<>'2025-12-30' then raise exception 'Card original não preservado: %',orig;end if;
 if qa_ciclos_20261014.porcentagem_pagamento(c)<>0 or qa_ciclos_20261014.pode_agendar(c) then raise exception 'Plano novo herda pagamentos antigos';end if;
 if qa_ciclos_20261014.salvar_reparcelamento_manual(c,60,20000,'2026-08-30',f,null,k,p->>'assinatura','qa')<>r then raise exception 'Idempotência falhou';end if;
 update qa_ciclos_20261014.boletos set status='pago' where cliente_id=c and not arquivada and numero_parcela<=47;
 if qa_ciclos_20261014.pode_agendar(c) then raise exception '60x liberado com menos de 80 por cento';end if;
 update qa_ciclos_20261014.boletos set status='pago' where cliente_id=c and not arquivada and numero_parcela=48;
 if not qa_ciclos_20261014.pode_agendar(c) then raise exception '60x não liberado com 48 de 60';end if;
 f:='[{"quantidade":72,"valor":445.05}]';p:=qa_ciclos_20261014.previa_reparcelamento_manual(c,72,22000,'2027-01-31',f,null);
 if (p->>'totalPlano')::numeric<>32043.60 then raise exception 'Valor informado sofreu abatimento';end if;
 perform qa_ciclos_20261014.salvar_reparcelamento_manual(c,72,22000,'2027-01-31',f,null,gen_random_uuid(),p->>'assinatura','qa');
 if qa_ciclos_20261014.financeiro_plano_original(c)<>orig then raise exception 'Plano original regravado';end if;
 if (select valor_total_plano from qa_ciclos_20261014.clientes where id=c)<>32043.60 or (select valor_contrato from qa_ciclos_20261014.clientes where id=c)<>22000 then raise exception 'Resumo ou nova carta não atualizados';end if;
 p:=qa_ciclos_20261014.previa_reparcelamento_manual(c,17,22000,'2027-01-31','[{"quantidade":17,"valor":700}]',null);
 update qa_ciclos_20261014.boletos set data_vencimento='2027-02-01' where cliente_id=c and not arquivada and numero_parcela=1;
 blocked:=false;begin perform qa_ciclos_20261014.salvar_reparcelamento_manual(c,17,22000,'2027-01-31','[{"quantidade":17,"valor":700}]',null,gen_random_uuid(),p->>'assinatura','qa');exception when others then blocked:=true;end;
 if not blocked then raise exception 'Prévia obsoleta aceita';end if;
 c:=gen_random_uuid();insert into qa_ciclos_20261014.clientes(id,nome_completo,cpf,data_nascimento,valor_contrato,quantidade_parcelas) values(c,'QA MANUAL FLEX','11144477735','1990-01-01',12000,36);
 f:='[{"quantidade":6,"valor":300},{"quantidade":30,"valor":null}]';p:=qa_ciclos_20261014.previa_reparcelamento_manual(c,36,12000,'2027-01-31',f,15000);
 perform qa_ciclos_20261014.salvar_reparcelamento_manual(c,36,12000,'2027-01-31',f,15000,gen_random_uuid(),p->>'assinatura','qa');
 if exists(select 1 from qa_ciclos_20261014.boletos_ativas where cliente_id=c and valor<>case when numero_parcela<=6 then 300 else 440 end) then raise exception 'Flex regrediu';end if;
 perform qa_ciclos_20261014.reagendar_ciclo_financeiro(c,'2027-02-28','qa');
 if (select sum(valor) from qa_ciclos_20261014.boletos_ativas where cliente_id=c)<>15000 then raise exception 'Reagendamento mudou Flex';end if;
end $$;
rollback;
