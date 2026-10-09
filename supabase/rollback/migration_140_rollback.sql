-- Rollback da migration_140: remove os tokens FCM do Android (os aparelhos registrados são perdidos).
-- ATENÇÃO: sem esta tabela o App não registra aparelhos nem envia push nativo; volte também o App
-- (worker/android-push-api.ts e worker/android-fcm-sender.ts) ou desligue o FCM antes.
drop index if exists public.idx_android_push_tokens_updated;
drop index if exists public.idx_android_push_tokens_cliente_device;
drop index if exists public.idx_android_push_tokens_cliente;
drop table if exists public.android_push_tokens;
