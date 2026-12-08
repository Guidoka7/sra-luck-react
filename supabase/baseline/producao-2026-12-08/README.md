# Banco de produção — estrutura em 08/12/2026

Cópia fiel da **estrutura** do banco de produção antigo (`sbohknqapprimtspczio`, conta antiga, plano gratuito),
lida do catálogo do Postgres, para montar o projeto novo **`sra-luck-app`** (`fihtignyuljdqzcdwkgu`, São Paulo,
organização `sraluck1101's Org`). **Nenhum dado** de cliente está aqui; os dados ficam para a virada.

Esta pasta passa a ser a fonte de verdade do schema (os arquivos `supabase/migration_*.sql` são o histórico e
não reconstroem o banco sozinhos: parte das tabelas foi criada pelo painel).

| Arquivo | Conteúdo |
|---|---|
| `00_extensoes.sql` | pgcrypto, uuid-ossp, pg_stat_statements, vault, pg_net, pg_cron |
| `01_tipos_tabelas.sql` | esquema `sra_internal`, 15 enums, 87 tabelas (só colunas) |
| `02_funcoes.sql` | 137 funções/RPCs (`public` e `sra_internal`) |
| `03_views.sql` | `vw_notificacoes_resumo`, `vw_vendas_validas_bi` (security_invoker) |
| `04_pos.sql` | padrões, PK/únicas/checks, estrangeiras, índices, triggers, RLS, política, permissões (`anon`/`authenticated`/`service_role`), comentários, Realtime, 4 buckets privados |
| `05_cron.sql` | 8 rotinas do pg_cron, criadas **desligadas** (como estavam no banco antigo) |

Aplicar na ordem 00 → 05. Fica de fora, por ser configuração ou segredo, e é feito à mão:

- Cofre (Vault): `sra_luck_cron_secret` e `sra_luck_app_url` (`select vault.create_secret('<valor>', '<nome>')`).
- Autenticação (URL do site, redirecionamentos, SMTP, modelos de e-mail): painel → Authentication.
- Arquivos dos buckets e usuários do `auth`: na virada, junto com os dados.
- A Edge Function `migration-storage-probe` do projeto antigo era só um teste e não foi copiada.
