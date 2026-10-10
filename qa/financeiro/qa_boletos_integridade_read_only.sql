-- Integridade financeira de boletos Sra. Luck; SOMENTE SELECT.
-- Projeto operacional: xkoewdrblitvzxqpnvfk.
-- NÃO reabre, baixa, estorna, importa, sincroniza nem altera pagamentos.
-- NÃO exibe CPF, nome, ID de cliente, ID de cobrança, boleto, comprovante.
-- Os valores de `valor_recebido` podem estar ausentes em baixas históricas:
-- não inferir recebimentos a partir do valor nominal nem preencher automaticamente.

with duplicidade_contrato as (
  select contrato_credito_id,numero_parcela
  from public.boletos
  where contrato_credito_id is not null and numero_parcela is not null
  group by 1,2 having count(*)>1
), duplicidade_externa as (
  select external_charge_id from public.boletos
  where nullif(trim(external_charge_id),'') is not null
  group by 1 having count(*)>1
), duplicidade_ca as (
  select conta_azul_id from public.boletos
  where nullif(trim(conta_azul_id),'') is not null
  group by 1 having count(*)>1
), status_financeiro as (
  select status::text as situacao,count(*) as parcelas,
    coalesce(sum(valor),0)::text as valor_nominal,
    count(*) filter(where data_pagamento is not null) as com_data_pagamento,
    count(*) filter(where recebido_em is not null) as com_recebido_em,
    count(*) filter(where valor_recebido is not null) as com_valor_recebido
  from public.boletos group by status::text
)
select jsonb_build_object(
  'capturado_em',now(),
  'parcelas',(select count(*) from public.boletos),
  'valor_nominal_total', (select coalesce(sum(valor),0)::text from public.boletos),
  'valores_nominais_nulos_ou_negativos', (select count(*) from public.boletos where valor is null or valor<0),
  'valores_com_fracao_de_centavo', (select count(*) from public.boletos where valor*100<>trunc(valor*100)),
  'recebimentos_com_fracao_de_centavo', (select count(*) from public.boletos where valor_recebido*100<>trunc(valor_recebido*100)),
  'parcelas_sem_cliente', (select count(*) from public.boletos b where b.cliente_id is null or not exists(select 1 from public.clientes c where c.id=b.cliente_id)),
  'numeracao_invalida', (select count(*) from public.boletos where numero_parcela>total_parcelas or numero_parcela<=0 or total_parcelas<=0),
  'contratos_com_parcela_repetida', (select count(*) from duplicidade_contrato),
  'cobrancas_externas_repetidas', (select count(*) from duplicidade_externa),
  'vinculos_conta_azul_repetidos', (select count(*) from duplicidade_ca),
  'pagas_sem_data', (select count(*) from public.boletos where status::text='pago' and data_pagamento is null and recebido_em is null),
  'nao_pagas_com_data_pagamento', (select count(*) from public.boletos where status::text='nao_pago' and data_pagamento is not null),
  'pagas_sem_valor_recebido', (select count(*) from public.boletos where status::text='pago' and valor_recebido is null),
  'situacoes',(select coalesce(jsonb_agg(to_jsonb(status_financeiro) order by situacao),'[]'::jsonb) from status_financeiro)
) as qa_financeiro;
