-- ============================================================================
-- MIGRATION 007: Arquivo do boleto original (carnê cortado por página)
--
-- O admin faz upload de um único PDF do carnê (uma página por parcela) e o
-- sistema corta e associa cada página à parcela correspondente. Isso é
-- diferente do comprovante_url (que a CLIENTE envia como prova de pagamento).
-- ============================================================================

alter table boletos add column if not exists boleto_url text;
comment on column boletos.boleto_url is 'Caminho no Storage (bucket boletos-clientes) da página individual do carnê cortada pelo admin, para a cliente visualizar/baixar o boleto original.';