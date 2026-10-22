-- Hardening posterior à migração 151 no projeto sra-luck-production.
-- A função usa apenas funções internas do PostgreSQL, sem objetos do schema public.
-- Fixa explicitamente o search_path e elimina o aviso function_search_path_mutable.
begin;
alter function public.agenda_termos_horarios_validos(text[])
  set search_path = pg_catalog;
commit;
