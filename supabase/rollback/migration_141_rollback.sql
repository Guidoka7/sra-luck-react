-- Rollback da migration_141: remove apenas a função (nenhum dado foi alterado pela migration).
drop function if exists public.agenda_mover_etapa(uuid, text, text, text);
