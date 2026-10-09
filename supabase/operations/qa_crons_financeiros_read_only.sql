-- QA OPERACIONAL, SOMENTE LEITURA: dois agendadores pg_cron / notificações
-- Executar APENAS no Supabase de produção Sra. Luck (project ref xkoewdrblitvzxqpnvfk)
-- NÃO executa o cron, NÃO envia notificações, NÃO lê CPF/e-mail/textos de mensagens,
-- NÃO imprime secrets do Vault, tokens, IDs de clientes, URLs internas nem conteúdo push.
-- Observações: status 'succeeded' do pg_cron = função SQL concluiu; no caso de
-- pg_net assíncrono NÃO comprova resposta HTTP nem entrega ao dispositivo.
-- push_status 'enviada' indica tentativa aceita pelo provedor, NÃO leitura pela cliente.
-- Grupos repetidos na mesma data são SINAIS PARA CONFERÊNCIA, não prova de duplicidade indevida.

with cron_status as (
  select coalesce(jsonb_agg(
    jsonb_build_object('job',jobname,'active',active,'schedule',schedule)
    order by jobname), '[]'::jsonb) result
  from cron.job
  where jobname in ('mensagem-do-dia-diaria','notificacoes-financeiras-diaria')
), cron_runs as (
  select coalesce(jsonb_agg(
    jsonb_build_object('job',s.jobname,'runs_72h',s.runs,
      'succeeded_72h',s.ok,'failed_72h',s.failed,'last_run_at',s.last_run)
    order by s.jobname),'[]'::jsonb) result
  from (
    select j.jobname,
      count(d.runid) filter(where d.start_time >= now()-interval '72 hours') as runs,
      count(d.runid) filter(where d.start_time >= now()-interval '72 hours' and d.status='succeeded') as ok,
      count(d.runid) filter(where d.start_time >= now()-interval '72 hours' and d.status<>'succeeded') as failed,
      max(d.start_time) as last_run
    from cron.job j
    left join cron.job_run_details d on d.jobid=j.jobid
    where j.jobname in ('mensagem-do-dia-diaria','notificacoes-financeiras-diaria')
    group by j.jobname
  ) s
), push_summary as (
  select coalesce(jsonb_agg(
    jsonb_build_object('push_status',coalesce(q.push_status,'sem_status'),
      'rows',q.total,'push_sent_attempts',q.sent,'push_failed_attempts',q.failed)
    order by q.push_status),'[]'::jsonb) result
  from (
    select push_status,count(*) total,
      sum(coalesce(push_enviadas,0)) sent,
      sum(coalesce(push_falhas,0)) failed
    from public.notificacao_logs
    where created_at >= now()-interval '72 hours'
    group by push_status
  ) q
), duplicates as (
  select tipo,count(*) repeated_groups,
    coalesce(sum(q.total-1),0) additional_entries
  from (
    select tipo,cliente_id,referencia_id,
      (created_at at time zone 'America/Sao_Paulo')::date as dia,
      count(*) total
    from public.notificacao_logs
    where created_at >= now()-interval '72 hours'
      and tipo in ('parcela_atrasada','parcela_vencer')
    group by 1,2,3,4
    having count(*) > 1
  ) q
  group by tipo
)
select jsonb_build_object(
  'captured_at',now(),
  'cron_jobs',(select result from cron_status),
  'cron_runs_72h',(select result from cron_runs),
  'daily_message_today',(
    select coalesce(jsonb_agg(jsonb_build_object('status',status,'rows',count_rows)),'[]'::jsonb)
    from (
      select status,count(*) count_rows
      from public.mensagens_do_dia
      where data = (now() at time zone 'America/Sao_Paulo')::date
      group by status
    ) c
  ),
  'push_72h',(select result from push_summary),
  'overdue_repeated_groups_72h',(
    select coalesce(jsonb_agg(jsonb_build_object('type',tipo,'groups',repeated_groups,
      'extra_entries',additional_entries)),'[]'::jsonb)
    from duplicates
  ),
  'configured_overdue_interval_hours',(
    select valor from public.notificacoes_config
    where chave='frequencia_atraso_horas' limit 1
  ),
  'pg_net_responses_retained',(select count(*) from net._http_response),
  -- O pg_net mantém respostas por curto prazo; lista vazia NÃO prova ausência de disparo.
  -- Não exibe corpo de resposta, URL, headers, tokens ou identidade da cliente.
  'finance_cron_http_today',(
    select coalesce(jsonb_agg(jsonb_build_object(
      'at',r.created,
      'http_status',r.status_code,
      'timed_out',r.timed_out,
      'had_transport_error',r.error_msg is not null,
      'overdue_sent',r.payload #>> '{atrasos,enviadas}',
      'overdue_skipped',r.payload #>> '{atrasos,ignoradas}',
      'due_sent',r.payload #>> '{vencimentos,enviadas}'
    ) order by r.created),'[]'::jsonb)
    from (
      select created,status_code,timed_out,error_msg,
        case when content ~ '^\\s*\\{' then content::jsonb else '{}'::jsonb end as payload
      from net._http_response
      where created >= (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') + interval '11 hours 5 minutes'
        and created < (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') + interval '11 hours 8 minutes'
    ) r
    where r.payload ? 'atrasos'
  )
) as operational_health_report;
