-- Fundação iOS / Firebase FCM: migração aditiva.
-- NÃO aplicar em produção enquanto Bundle ID, APNs e backend iOS não forem homologados.
-- Tokens de iPhone nunca são inseridos na tabela android_push_tokens.
create table if not exists public.ios_push_tokens (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  token text not null unique check (char_length(token) between 32 and 4096),
  device_key text not null check (char_length(device_key) between 8 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ios_push_tokens_cliente
  on public.ios_push_tokens (cliente_id);
create index if not exists idx_ios_push_tokens_cliente_device
  on public.ios_push_tokens (cliente_id, device_key);
create index if not exists idx_ios_push_tokens_updated
  on public.ios_push_tokens (updated_at desc);
alter table public.ios_push_tokens enable row level security;
-- Não criar políticas anon/authenticated: o Worker usa service_role depois
-- de autenticar a sessão HTTP-only da cliente, como no Android.
