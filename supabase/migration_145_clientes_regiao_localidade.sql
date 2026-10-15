-- Cadastro geográfico: atualização aditiva, sem histórico retroativo nem backfill.
-- Aplicar inicialmente apenas em banco de QA/Preview; produção após homologação.
alter table public.clientes add column if not exists regiao_origem text;
comment on column public.clientes.regiao_origem is 'Região, bairro ou localidade declarada. No DF pode ser uma das 35 Regiões Administrativas; não equivale a município.';
-- municipio_ibge permanece nullable/opcional; não há update nas linhas antigas.
