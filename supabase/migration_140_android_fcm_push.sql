-- Sra. Luck Android / Firebase Cloud Messaging (FCM).
-- Apenas código nesta branch; não executar em produção sem revisão/migração.
-- Um token representa UMA instalação, nunca uma identidade de cliente.
create table if not exists public.android_push_tokens (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  token text not null unique check (char_length(token) between 32 and 4096),
  device_key text not null check (char_length(device_key) between 8 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_android_push_tokens_cliente
  on public.android_push_tokens (cliente_id);
create index if not exists idx_android_push_tokens_cliente_device
  on public.android_push_tokens (cliente_id, device_key);
create index if not exists idx_android_push_tokens_updated
  on public.android_push_tokens (updated_at desc);
alter table public.android_push_tokens enable row level security;
-- Sem políticas de acesso direto por anon/authenticated: somente service_role,
-- acessado pelo Worker depois da verificação da sessão da cliente.

