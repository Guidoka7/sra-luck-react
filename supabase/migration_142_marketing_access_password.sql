-- SENHA COMPARTILHADA / MARKETING — MIGRATION SOMENTE PARA HOMOLOGAÇÃO
-- Aplicar e auditar em banco DEV antes de ativar. Nenhum segredo em plaintext.
begin;
create table if not exists public.marketing_access_config (
  id text primary key check(id='marketing'),
  password_salt text not null check(length(password_salt)>=20),
  password_hash text not null check(length(password_hash)>=20),
  iterations integer not null default 240000 check(iterations>=240000),
  revision integer not null default 1 check(revision>0),
  updated_at timestamptz not null default now()
);
create table if not exists public.marketing_access_failures (
  id bigint generated always as identity primary key,
  actor_key text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists marketing_access_failures_key_time_idx
  on public.marketing_access_failures(actor_key,attempted_at desc);
alter table public.marketing_access_config enable row level security;
alter table public.marketing_access_failures enable row level security;
revoke all on public.marketing_access_config from public,anon,authenticated;
revoke all on public.marketing_access_failures from public,anon,authenticated;
grant select,insert,update on public.marketing_access_config to service_role;
grant select,insert,delete on public.marketing_access_failures to service_role;
comment on table public.marketing_access_config is 'Hash PBKDF2 da senha compartilhada de Marketing, configurada somente via Console Dev autorizado.';
comment on table public.marketing_access_failures is 'Controle de tentativas incorretas por sessão administrativa; nenhum texto de senha é salvo.';
commit;
