# Histórico aplicado no banco — conferência de 09/10/2026

Esta pasta guarda o SQL de migrations que **já foram aplicadas** no banco, mas que não tinham arquivo equivalente na `main`. **Não reaplicar.** Elas existem aqui para que o repositório registre o que de fato rodou no banco.

- Fonte: tabela `supabase_migrations.schema_migrations` do projeto antigo `sbohknqapprimtspczio`, lida em 09/10/2026. Esse banco foi a produção até 07/10/2026 e serviu de base para o projeto atual `xkoewdrblitvzxqpnvfk`.
- Nome dos arquivos: `<version>_<name>.sql`, exatamente como está registrado no banco.
- Cada arquivo foi conferido por MD5 contra o banco: idêntico byte a byte, ou o mesmo SQL com diferença apenas em comentários e espaços. A regra de normalização está em `scripts/conferir-migrations.mjs`.

## Resultado da conferência (117 migrations registradas no banco antigo)

| Situação | Só a `main` | Com esta pasta | Com esta pasta e o PR #117 |
|---|---|---|---|
| Texto idêntico a um arquivo do repositório | 18 | 33 | 33 |
| Mesmo SQL, só comentários ou espaços diferentes | 57 | 66 | 67 |
| Sem arquivo equivalente | 42 | 18 | 17 |

O PR #117 traz `supabase/operations/pause_legacy_schedulers_20261008.sql`, o script que pausou os agendadores do banco antigo em 08/10/2026 (registrado lá como `20261008120141_pause_legacy_schedulers_after_production_migration`).

### Nesta pasta (24 arquivos)

Recuperadas do histórico do banco (não existiam em nenhuma branch), idênticas byte a byte:

- `20260814160959_add_login_cliente_rpc` (função removida depois; mantida só como registro)
- `20260814181234_migration_007_boleto_arquivo`
- `20260814184417_criar_funcoes_porcentagem_pagamento_pode_agendar`
- `20260814190809_desconto_pix_juros_multa`
- `20260824171747_terms_signature_schedule`
- `20260914172716_fase12_revoke_public_execute`
- `20260924162848_migration_091b_pg_net_schema_extensions`
- `20260929221214_crm_atribuicao_evidencias` (cria `crm_atribuicao_controle`, `crm_atribuicoes` e `crm_atribuicao_historico`)
- `20260930024748_crm_atribuicao_guardas`

Copiadas de branches que nunca chegaram à `main`:

| Arquivo | Origem | Conferência |
|---|---|---|
| `20260915120928_lgpd_consentimento_indicacoes` | `security/lgpd-hardening` (`migration_052`) | mesmo SQL |
| `20260915121206_lgpd_auditoria_continua` | `security/lgpd-hardening` (`migration_053`) | mesmo SQL |
| `20260917200205_proteger_exclusao_cliente_financeiro` | PR #47 `fix/admin-reliability` (`migration_043`) | mesmo SQL |
| `20260918153427_cliente_detail_drawer` | PR #48 `feat/cliente-detail-drawer` (`migration_052`) | mesmo SQL |
| `20260918153437_clientes_rascunho_opcional` | PR #48 (`migration_053`) | idêntico |
| `20260918155030_clientes_rascunho_sem_defaults_financeiros` | PR #48 (`migration_054`) | mesmo SQL |
| `20260918155632_clientes_percentual_minimo_agendar` | PR #48 (`migration_055`) | mesmo SQL |
| `20260918160818_clientes_acesso_app` | PR #48 (`migration_056`) | mesmo SQL |
| `20260918165055_clientes_origem_rd_station` | PR #48 (`migration_057`) | mesmo SQL |
| `20260918183846_financeiro_comprovante_enviado_em` | PR #48 (`migration_058_comprovante_enviado_em`) | idêntico |
| `20260918185215_pode_agendar_percentual_cliente` | PR #48 (`migration_059`) | mesmo SQL |
| `20260918225218_agenda_operacional_definitiva` | PR #48 (`migration_060`) | idêntico |
| `20260918231741_agenda_percentual_parcelas_reais` | PR #48 (`migration_061`) | idêntico |
| `20260918233350_agenda_quitacao_valor_editado` | PR #48 (`migration_062`) | idêntico |
| `20260919012645_agenda_liberada_etapa_4` | PR #48 (`migration_063`) | idêntico |

Exemplo do impacto: `clientes.acesso_app_liberado`, usada no login da cliente na `main`, só é criada por `20260918160818_clientes_acesso_app`. Antes desta pasta, um banco montado apenas com os arquivos da `main` não suportava o login. Por isso os PRs #47 e #48 não podem ser simplesmente descartados: as migrations deles estão em produção.

### Ainda sem arquivo equivalente (17)

Em 14 casos existe na `main` um arquivo com o mesmo nome, mas o **conteúdo** difere do que foi aplicado (não só a formatação). Nos outros 3 o arquivo existe só numa branch, também com conteúdo diferente. Não se sabe qual versão está na produção atual sem conferir lá: depende de como ela foi montada a partir do banco antigo.

| Versão aplicada | Nome no banco | Arquivo com conteúdo diferente |
|---|---|---|
| 20260911174032 | migration_034_hardening_acesso_financeiro | `supabase/migration_034_hardening_acesso_financeiro.sql` |
| 20260914152008 | credenciais_integracoes | `supabase/migration_035_credenciais_integracoes.sql` |
| 20260914172653 | fase12_hardening_seguranca | `supabase/migration_044_fase12_hardening_seguranca.sql` |
| 20260915003409 | clube_endurecimento | `supabase/migration_048_clube_endurecimento.sql` |
| 20260915021252 | observabilidade_logs | `supabase/migration_049_observabilidade_logs.sql` |
| 20260915022056 | observabilidade_contexto | `supabase/migration_050_observabilidade_contexto.sql` |
| 20260915110159 | security_lgpd_hardening | só na branch `security/lgpd-hardening` (`migration_049`) |
| 20260915110741 | lgpd_audit_minimization | só na branch `security/lgpd-hardening` (`migration_050`) |
| 20260915110928 | security_action_rate_limit | só na branch `security/lgpd-hardening` (`migration_051`) |
| 20260915194249 | fix_notificacao_logs_fk | `supabase/migration_051_fix_notificacao_logs_fk.sql` |
| 20260922210746 | agenda_realtime_sync | `supabase/migration_071_agenda_realtime_sync.sql` |
| 20260922214827 | previsao_elegibilidade_realocacao | `supabase/migration_072_previsao_elegibilidade_realocacao.sql` |
| 20260924001857 | migration_083_clube_resgates_status | `supabase/migration_083_clube_resgates_status.sql` |
| 20260924104358 | migration_085_monitoramento_acessos | `supabase/migration_085_monitoramento_acessos.sql` |
| 20260924104410 | migration_089_mensagem_do_dia_aprovacao | `supabase/migration_089_mensagem_do_dia_aprovacao.sql` |
| 20260924162711 | migration_091_crm_conta_azul_sincronizacao | `supabase/migration_091_crm_conta_azul_sincronizacao.sql` |
| 20260928184033 | migration_113_integracao_pendencias | `supabase/migration_113_integracao_pendencias.sql` |

### Outras divergências encontradas

- `supabase/migrations/20260929172408_rd_vendedora_campos_comerciais.sql` tem o mesmo texto do que foi aplicado, mas está registrado no banco como `20260929172510` (`migration_118_rd_vendedora_campos_comerciais`). Um `supabase db push` acharia que ela não foi aplicada.
- Numeração: há prefixos repetidos (010, 011, 016, 017, 018, 019, 022, 023, 025, 027, 043, ...), números 049–063 usados em paralelo por branches diferentes, salto de 127 para 140, a 141 reservada no PR #120 e a 140 sem rollback.
- Depois de 07/10 a produção recebeu SQL que não existe no banco antigo: 124, 125, 126, 127, 140 e os scripts do PR #117 (guardas dos agendadores, reconciliação de catálogos, configuração do cofre e checkpoint), aplicados em 08/10 e versionados pelo PR #117. Conferir na produção.
- As funções de ensaio de carga `loadtest_*` (096–108) estão no banco de produção.

## Como conferir a produção (`xkoewdrblitvzxqpnvfk`)

1. No SQL Editor da produção, rode a consulta abaixo e salve o resultado como `historico.json`:

   ```sql
   select json_agg(h order by h.version) from (
     select m.version, m.name,
            md5(array_to_string(m.statements, E'\n')) as md5,
            (select md5(string_agg(l, E'\n' order by sidx, ord))
               from (select s.sidx, t.ord, btrim(t.line, E' \t\r') as l
                       from unnest(m.statements) with ordinality as s(stmt, sidx)
                       cross join lateral regexp_split_to_table(s.stmt, E'\n') with ordinality as t(line, ord)) x
              where l <> '' and l !~ '^--') as norm_md5
     from supabase_migrations.schema_migrations m
   ) h;
   ```

2. Rode `node scripts/conferir-migrations.mjs historico.json`. O relatório mostra, para cada migration aplicada, se há arquivo idêntico, só com formatação diferente ou sem equivalente.
3. Para cada linha `sem_equivalente`, exporte o texto aplicado e grave nesta pasta com o nome `<version>_<name>.sql`. A conferência é feita de novo pelo script:

   ```sql
   select array_to_string(statements, E'\n') from supabase_migrations.schema_migrations where version = '<version>';
   ```

4. Solução definitiva recomendada: gerar o esquema da produção como nova linha de base (`supabase db dump --db-url "$SUPABASE_DB_URL" -f supabase/baseline/producao-AAAAMMDD.sql`, ou `pg_dump --schema-only`). A partir dela, nenhum SQL deve ir para produção sem antes existir como arquivo versionado em `supabase/migrations/<timestamp>_<nome>.sql`.
