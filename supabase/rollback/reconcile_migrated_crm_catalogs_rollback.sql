-- Só restaurar se ainda não houve carga real; não sobrescrever progresso novo.
insert into public.integracao_catalogos(provedor,chave,dados,atualizado_em,duracao_ms,erro,erro_em)
select r.provedor,r.chave,r.dados,r.atualizado_em,r.duracao_ms,r.erro,r.erro_em
from sra_internal.operational_checkpoints cp
cross join lateral jsonb_populate_recordset(null::public.integracao_catalogos,cp.snapshot->'catalogos') r
where cp.task_key='crm_safety_20261008_stale_catalogs'
and not exists(select 1 from public.integracao_catalogos c where c.provedor='rd_station' and c.chave='crm_validacao_segura')
on conflict(provedor,chave) do update set dados=excluded.dados,atualizado_em=excluded.atualizado_em,duracao_ms=excluded.duracao_ms,erro=excluded.erro,erro_em=excluded.erro_em;
