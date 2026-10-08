-- Rollback da migration_125: remove o processador agendado e a reivindicação da fila do webhook RD.
-- Os jobs já gravados em integracao_fila (provedor 'rd_station') ficam como histórico; a coluna
-- grupo é mantida (nullable, não usada por outros fluxos) para não perder o histórico de serialização.
-- ATENÇÃO: sem esta migration o webhook novo não consegue processar a fila; volte também o App.
select cron.unschedule(jobid) from cron.job where jobname = 'integracoes-rd-webhook-fila';
drop function if exists public.integracoes_disparar_fila_rd();
drop function if exists public.integracao_fila_rd_reivindicar(integer, integer);
drop index if exists public.integracao_fila_rd_webhook_idx;
drop index if exists public.integracao_fila_rd_webhook_grupo_idx;
