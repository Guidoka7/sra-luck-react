-- Estrutura do banco de produção do app Sra. Luck (projeto antigo sbohknqapprimtspczio), lida do catálogo em 08/12/2026.
-- Rotinas do pg_cron. No banco antigo estavam TODAS desligadas; aqui são criadas desligadas também.
-- Ligar só na virada, depois de cadastrar no cofre (Vault) os segredos sra_luck_cron_secret e sra_luck_app_url:
--   select cron.alter_job(jobid, active := true) from cron.job where jobname = '<nome>';

select cron.schedule('agenda-v46-liberacoes', '* * * * *', 'select public.agenda_processar_liberacoes_v46();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'agenda-v46-liberacoes';
select cron.schedule('auth-rate-limit-cleanup', '17 3 * * *', 'select public.login_limpar_rate_limits_expirados();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'auth-rate-limit-cleanup';
select cron.schedule('integracoes-sync-15min', '*/15 * * * *', 'select public.integracoes_disparar_sync();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'integracoes-sync-15min';
select cron.schedule('notificacoes-lembretes-agenda', '0 11 * * *', 'select public.notificacoes_lembretes_agenda();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'notificacoes-lembretes-agenda';
select cron.schedule('integracoes-crm-continuacao', '5,10,20,25,35,40,50,55 * * * *', 'select public.integracoes_disparar_continuacao_crm();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'integracoes-crm-continuacao';
select cron.schedule('notificacoes-financeiras-diaria', '5 11 * * *', 'select public.rotinas_disparar(''notificacoes-financeiras'');');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'notificacoes-financeiras-diaria';
select cron.schedule('mensagem-do-dia-diaria', '5 3 * * *', 'select public.rotinas_disparar(''mensagem-do-dia'');');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'mensagem-do-dia-diaria';
select cron.schedule('integracoes-rd-webhook-fila', '* * * * *', 'select public.integracoes_disparar_fila_rd();');
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'integracoes-rd-webhook-fila';
