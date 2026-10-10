-- PROPOSTA DE MIGRATION 141 (NÃO APLICAR AUTOMATICAMENTE)
-- Cadastro inicial opcional: PIN, UF/cidade e configurações sob controle do Dev.
-- Esta migration precisa ser aplicada e verificada em DEV antes de qualquer toggle.
begin;
alter table public.regras_operacionais
  add column if not exists app_pin_habilitado boolean not null default false,
  add column if not exists app_localizacao_habilitada boolean not null default false,
  add column if not exists app_localizacao_obrigatoria boolean not null default false;
alter table public.regras_operacionais
  drop constraint if exists regras_operacionais_localizacao_obrigatoria_check;
alter table public.regras_operacionais
  add constraint regras_operacionais_localizacao_obrigatoria_check
    check (not app_localizacao_obrigatoria or app_localizacao_habilitada);
alter table public.clientes
  add column if not exists uf_origem char(2),
  add column if not exists cidade_origem text,
  add column if not exists municipio_ibge integer;
alter table public.clientes
  drop constraint if exists clientes_localidade_completa_check;
alter table public.clientes
  add constraint clientes_localidade_completa_check
    check ((uf_origem is null and cidade_origem is null and municipio_ibge is null) or
      (uf_origem ~ '^[A-Z]{2}$' and char_length(cidade_origem) between 2 and 120 and municipio_ibge between 1000000 and 9999999));

create table if not exists public.cliente_pin_credenciais (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  salt text not null check (char_length(salt) >= 20),
  hash text not null check (char_length(hash) >= 20),
  iterations integer not null default 210000 check (iterations >= 210000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.cliente_pin_credenciais enable row level security;
revoke all on table public.cliente_pin_credenciais from anon, authenticated;
grant select,insert,update on public.cliente_pin_credenciais to service_role;
-- Sem policies para anon/authenticated: backend usa service-role após validar identidade.
comment on table public.cliente_pin_credenciais is 'Hash PBKDF2 server-side do PIN da cliente; nunca enviar hash/salt ao navegador.';
commit;
