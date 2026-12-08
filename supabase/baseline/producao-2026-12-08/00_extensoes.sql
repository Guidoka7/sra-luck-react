-- Estrutura do banco de produção do app Sra. Luck (projeto antigo sbohknqapprimtspczio), lida do catálogo em 08/12/2026.
-- Só estrutura, nenhum dado. Ordem de aplicação: 00 → 05. Extensões.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
