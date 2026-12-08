-- Aplicado em 08/12/2026 no sra-luck-app. Não existia no banco antigo (a migration_140 nunca foi aplicada lá).
-- Tabela dos aparelhos Android (FCM). Só o servidor (service_role) acessa.
create table if not exists public.android_push_tokens (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  token text not null unique check (char_length(token) between 32 and 4096),
  device_key text not null check (char_length(device_key) between 8 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_android_push_tokens_cliente on public.android_push_tokens (cliente_id);
create index if not exists idx_android_push_tokens_cliente_device on public.android_push_tokens (cliente_id, device_key);
create index if not exists idx_android_push_tokens_updated on public.android_push_tokens (updated_at desc);
alter table public.android_push_tokens enable row level security;
revoke all on public.android_push_tokens from public, anon, authenticated;
grant delete, insert, references, select, trigger, truncate, update on public.android_push_tokens to service_role;
