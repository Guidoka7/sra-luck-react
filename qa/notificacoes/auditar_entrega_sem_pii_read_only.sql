-- Diagnóstico adicional somente leitura da entrega de notificações, sem dados pessoais.
-- Não lê IDs individuais, tokens, conteúdo de mensagens, dispositivos ou URLs.
-- Janela móvel: 7 dias. Não dispara push nem altera status/agenda.

with chave_repetida as (
 select cliente_id,chave_dedupe,count(*) n
 from public.notificacoes_cliente
 where chave_dedupe is not null and created_at >= now()-interval '7 days'
 group by 1,2 having count(*)>1
), grupos_por_dia as (
 select cliente_id,tipo,referencia_id,(created_at at time zone 'America/Sao_Paulo')::date dia,
        count(*) n,
        count(*) filter(where chave_dedupe is null) sem_chave,
        count(distinct chave_dedupe) chaves_distintas
 from public.notificacoes_cliente
 where created_at >= now()-interval '7 days'
 group by 1,2,3,4 having count(*)>1
), tipos_em_duplicidade as (
 select tipo,count(*) grupos,sum(n) notificacoes,sum(sem_chave) sem_chave,
        count(*) filter(where n=sem_chave) grupos_sem_chave,
        count(*) filter(where n=chaves_distintas) grupos_chaves_distintas
 from grupos_por_dia group by 1
), push_stats as (
 select status,push_status,count(*) n,
    coalesce(sum(push_enviadas),0) como_enviadas,
    coalesce(sum(push_falhas),0) como_falhas
 from public.notificacao_logs
 where created_at>=now()-interval '7 days'
 group by 1,2
)
select jsonb_build_object(
 'capturado_em',now(),
 'periodo','sete_dias_moveis',
 'notificacoes', (select count(*) from public.notificacoes_cliente where created_at>=now()-interval '7 days'),
 'com_chave',(select count(*) from public.notificacoes_cliente where chave_dedupe is not null and created_at>=now()-interval '7 days'),
 'sem_chave',(select count(*) from public.notificacoes_cliente where chave_dedupe is null and created_at>=now()-interval '7 days'),
 'chaves_repetidas',(select count(*) from chave_repetida),
 'grupos_mesmo_tipo_e_dia',(select count(*) from grupos_por_dia),
 'agrupamentos',coalesce((select jsonb_agg(to_jsonb(tipos_em_duplicidade) order by tipo) from tipos_em_duplicidade),'[]'::jsonb),
 'tipos_sem_chave',coalesce((select jsonb_agg(jsonb_build_object('tipo',tipo,'quantidade',total) order by tipo)
 from (select tipo,count(*) total from public.notificacoes_cliente where created_at>=now()-interval '7 days' and chave_dedupe is null group by tipo) t),'[]'::jsonb),
 'push_logs',coalesce((select jsonb_agg(to_jsonb(push_stats) order by status,push_status) from push_stats),'[]'::jsonb),
 'scheduler',coalesce((select jsonb_agg(jsonb_build_object('rotina',jobname,'ativa',active,'expressao',schedule) order by jobname)
 from cron.job where jobname in ('mensagem-do-dia-diaria','notificacoes-financeiras-diaria')),'[]'::jsonb)
) as diagnostico;
-- Grupos mesmo tipo/data NÃO são, por si, duplicatas de push entregue.
-- push_status='enviada' representa aceite do provedor, não chegada ao aparelho.
