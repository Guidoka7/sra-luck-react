-- Campo complementar de localidade, sem regravar registros anteriores.
-- Aplicar em DEV/Preview antes de promover aplicação. Não executar em produção neste PR.
alter table public.clientes add column if not exists regiao_origem text;
comment on column public.clientes.regiao_origem is
  'Região/Localidade declarada no Perfil; DF utiliza Região Administrativa. Não geocodificar endereço particular.';
-- A fonte geográfica do mapa continua sendo clientes; novas_vendas não é alterada.
