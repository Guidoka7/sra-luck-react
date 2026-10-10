-- QA de crons e duplicidade de notificações: APENAS SELECT.
-- Banco esperado: Supabase sra-luck-production (xkoewdrblitvzxqpnvfk).
-- Não dispara push, não lê CPF/nomes/corpos, não envia mensagens e não faz
-- update em tabelas de clientes. Duplicações de tipo/referência no mesmo dia
-- são sinais para inspeção, NÃO comprovação de envio duplicado.
with jobs as (
  select j.jobname,j.schedule,j.active,
  count(d.runid) filter (where d.start_time >= now()-interval '96 hours') runs_96h,
  count(d.runid) filter (where d.start_time >= now()-interval '96 hours' and d.status='succeeded') successes_96h,
  max(d.start_time) last_run
  from cron.job j left join cron.job_run_details d on d.jobid=j.jobid
  where j.jobname in ('mensagem-do-dia-diaria','notificacoes-financeiras-diaria','integracoes-crm-continuacao')
  group by 1,2,3
), dupe_key as (
  select cliente_id,chave_dedupe,count(*) n from public.notificacoes_cliente
  where chave_dedupe is not null group by 1,2 having count(*)>1
), same_ref_day as (
  select cliente_id,tipo,referencia_id,date_trunc('day',created_at) dia,
    count(*) n,
    count(distinct coalesce(evento,'(sem evento)')) as eventos_distintos,
    count(*) filter(where chave_dedupe is null) as sem_chave
  from public.notificacoes_cliente where referencia_id is not null
  group by 1,2,3,4 having count(*)>1
), logs_repeated as (
  select notificacao_id,count(*) n from public.notificacao_logs
  where notificacao_id is not null group by 1 having count(*)>1
)
select jsonb_build_object(
 'capturado_em',now(),
 'cron_jobs',coalesce((select jsonb_agg(jsonb_build_object('job',jobname,'active',active,'schedule',schedule,'runs_96h',runs_96h,'successes_96h',successes_96h,'last_run',last_run) order by jobname) from jobs),'[]'::jsonb),
 'notificacoes_internas',(select count(*) from public.notificacoes_cliente),
 'notificacoes_com_chave_dedupe',(select count(*) from public.notificacoes_cliente where chave_dedupe is not null),
 'grupos_dedupe_repetidos',(select count(*) from dupe_key),
 'grupos_mesma_ref_tipo_dia',(select count(*) from same_ref_day),
 'grupos_multi_evento_legitimos',(select count(*) from same_ref_day where eventos_distintos>1),
 'grupos_mesmo_evento_sem_chave',(select count(*) from same_ref_day where eventos_distintos=1 and sem_chave>0),
 'grupos_log_mesma_notificacao',(select count(*) from logs_repeated),
 'logs_push_por_status',coalesce((select jsonb_agg(jsonb_build_object('push_status',push_status,'quantidade',quantidade) order by push_status)
   from (select coalesce(push_status,'nao_informado') push_status,count(*) quantidade from public.notificacao_logs group by 1) x),'[]'::jsonb)
) as auditoria_notificacoes;

-- A aceitação de #12 precisa confirmar em deploy REAL a ausência de rotinas
-- duplicadas na Vercel (vercel.json sem cron) E conferir invocações/entregas.
-- Succeeded do pg_cron pode significar apenas conclusão do SQL, não HTTP 200.
