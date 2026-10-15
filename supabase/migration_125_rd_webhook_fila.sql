-- migration_125 — fila durável do webhook do RD Station (fim dos timeouts de 300 s na Vercel).
--
-- Problema (29/09 a 01/10/2026, ~16 mil "Task timed out after 300 seconds"): o webhook processava
-- a negociação inteira DENTRO da requisição HTTP (na Vercel o contexto waitUntil nunca chegava ao
-- Worker), relendo todas as vendas (19 mil+) a cada evento e disputando o limite de 120 consultas/min
-- do RD com a importação. O RD manda rajadas de eventos idênticos (mesma versão da negociação,
-- transaction_uuid diferente, ~0,2 s de intervalo): cada um virava um processamento completo.
--
-- Agora o webhook só autentica, valida e grava o evento em integracao_fila (migration_091, que já
-- tem estado, tentativas, max_tentativas, proxima_tentativa_em e chave_idempotencia UNIQUE) e
-- responde 202. Um processador curto (worker/rd-webhook-fila.ts) consome a fila com:
--   - grupo        = id da negociação no RD: no máximo um job "processando" por negociação; o evento
--                    mais novo de cada negociação é processado e os anteriores pendentes são encerrados
--                    como superados (o processamento relê a negociação atual no RD);
--   - lease        = proxima_tentativa_em enquanto "processando": job de execução que morreu volta à
--                    fila quando o lease vence, contando a tentativa;
--   - retentativa  = backoff exponencial até max_tentativas; depois "erro" (dead-letter) e pendência.
--
-- Sem tabela nova: integracao_fila não era usada por nenhum fluxo (provedor 'rd_station' isola estes jobs).
-- O RD continua SOMENTE LEITURA: nada aqui escreve no RD.
--
-- Não destrutiva. Rollback: supabase/rollback/migration_125_rollback.sql.

alter table public.integracao_fila add column if not exists grupo text;
comment on column public.integracao_fila.grupo is
  'Chave de serialização do job (RD: id da negociação). No máximo um job processando por grupo.';

create index if not exists integracao_fila_rd_webhook_idx
  on public.integracao_fila (estado, proxima_tentativa_em)
  where provedor = 'rd_station' and operacao = 'webhook_negociacao';
create index if not exists integracao_fila_rd_webhook_grupo_idx
  on public.integracao_fila (grupo, estado, created_at)
  where provedor = 'rd_station' and operacao = 'webhook_negociacao';

-- Reivindica até p_limite jobs devidos, um por negociação, de forma atômica.
--   1. Job "processando" com lease vencido (a execução morreu) volta para "pendente".
--   2. Por negociação, escolhe o evento pendente mais novo, só se nenhuma outra execução estiver com
--      um job da mesma negociação em andamento.
--   3. Marca "processando", soma a tentativa e grava o lease.
-- O advisory lock serializa as reivindicações (é curto: só esta transação), então duas execuções
-- simultâneas nunca pegam jobs da mesma negociação; FOR UPDATE SKIP LOCKED evita esperar linhas presas.
create or replace function public.integracao_fila_rd_reivindicar(p_limite integer default 10, p_lease_segundos integer default 120)
returns setof public.integracao_fila
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('integracao_fila:rd_station:webhook_negociacao'));

  update public.integracao_fila
     set estado = 'pendente', proxima_tentativa_em = now(), ultimo_erro = 'LEASE_EXPIRADO', updated_at = now()
   where provedor = 'rd_station' and operacao = 'webhook_negociacao'
     and estado = 'processando' and proxima_tentativa_em < now();

  return query
  with devidos as (
    select f.id, f.grupo, f.created_at
      from public.integracao_fila f
     where f.provedor = 'rd_station' and f.operacao = 'webhook_negociacao'
       and f.estado = 'pendente' and f.proxima_tentativa_em <= now()
       and f.grupo is not null
       and not exists (
         select 1 from public.integracao_fila p
          where p.provedor = 'rd_station' and p.operacao = 'webhook_negociacao'
            and p.grupo = f.grupo and p.estado = 'processando')
     for update of f skip locked
  ), mais_novo as (
    select distinct on (d.grupo) d.id, d.created_at
      from devidos d
     order by d.grupo, d.created_at desc, d.id desc
  ), escolhidos as (
    select m.id from mais_novo m
     order by m.created_at asc
     limit greatest(1, least(coalesce(p_limite, 10), 50))
  )
  update public.integracao_fila f
     set estado = 'processando',
         tentativas = f.tentativas + 1,
         proxima_tentativa_em = now() + make_interval(secs => greatest(30, least(coalesce(p_lease_segundos, 120), 600))),
         updated_at = now()
    from escolhidos e
   where f.id = e.id
  returning f.*;
end;
$$;

revoke all on function public.integracao_fila_rd_reivindicar(integer, integer) from public, anon, authenticated;
grant execute on function public.integracao_fila_rd_reivindicar(integer, integer) to service_role;

-- Rede de segurança: a cada minuto, chama o processador SÓ quando há job devido (pendente vencido
-- ou lease vencido). Fila vazia = nenhuma chamada ao App. Mesmo cofre e mesma autorização das
-- rotinas das migrations 091/117/118.
create or replace function public.integracoes_disparar_fila_rd()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_segredo text;
begin
  if not exists (
    select 1 from public.integracao_fila
     where provedor = 'rd_station' and operacao = 'webhook_negociacao'
       and estado in ('pendente', 'processando') and proxima_tentativa_em <= now()
  ) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'sra_luck_app_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'sra_luck_cron_secret';
  if v_url is null or v_segredo is null or v_url !~ '^https://' then
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/integracoes/rd-webhooks',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_segredo),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function public.integracoes_disparar_fila_rd() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'integracoes-rd-webhook-fila';
select cron.schedule('integracoes-rd-webhook-fila', '* * * * *', 'select public.integracoes_disparar_fila_rd();');
