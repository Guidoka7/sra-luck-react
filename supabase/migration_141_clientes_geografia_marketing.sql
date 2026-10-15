-- Marketing territorial: contratos que já existem em alguns bancos passam a ser
-- versionados de forma idempotente para DEV, QA e produção.
-- Não altera cadastro nem executa backfill. Não instala policies abertas.
alter table public.clientes
  add column if not exists uf_origem text,
  add column if not exists cidade_origem text,
  add column if not exists municipio_ibge text,
  add column if not exists modalidade_venda text;

comment on column public.clientes.uf_origem is 'UF declarada no perfil pela equipe; não inferir por DDD/IP.';
comment on column public.clientes.cidade_origem is 'Cidade declarada no perfil; validar junto à UF antes de agregar.';
comment on column public.clientes.municipio_ibge is 'Código de município informado/validado, sem geocodificação implícita.';
comment on column public.clientes.modalidade_venda is 'Online/presencial de venda comprovada no RD ou corrigida no Perfil.';
