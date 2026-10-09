-- Recria as funções que ficaram de fora quando a migration 003 foi aplicada
-- (só gerar_boletos_cliente existia). São as mesmas definições da migration
-- 004, já cobrindo o plano de 72x.

create or replace function porcentagem_pagamento(p_cliente_id uuid)
returns numeric
language sql
stable
as $$
  select coalesce(
    round(
      (count(*) filter (where status = 'pago')::numeric / nullif(max(total_parcelas), 0)) * 100,
      1
    ),
    0
  )::numeric
  from boletos
  where cliente_id = p_cliente_id;
$$;

create or replace function pode_agendar(p_cliente_id uuid)
returns boolean
language sql
stable
as $$
  select case
    when c.quantidade_parcelas is null then false
    when c.quantidade_parcelas in (12, 18, 24) then
      porcentagem_pagamento(p_cliente_id) >= 60
    when c.quantidade_parcelas = 36 then
      porcentagem_pagamento(p_cliente_id) >= 70
    when c.quantidade_parcelas in (48, 60, 72) then
      porcentagem_pagamento(p_cliente_id) >= 80
    else false
  end
  from clientes c
  where c.id = p_cliente_id;
$$;
