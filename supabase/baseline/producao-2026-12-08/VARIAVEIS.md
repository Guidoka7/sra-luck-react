# Variáveis de ambiente para o projeto novo (`sra-luck-app`)

Cadastrar na Vercel (Settings → Environment Variables) quando o app for apontado para o banco novo.
**Nunca** colocar segredos neste arquivo nem em commit.

## Mudam para o banco novo (valores públicos)

| Variável | Valor |
|---|---|
| `VITE_SUPABASE_URL` | `https://fihtignyuljdqzcdwkgu.supabase.co` |
| `SUPABASE_URL` | `https://fihtignyuljdqzcdwkgu.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | chave **anon** (legacy) do projeto novo: painel → Settings → API Keys → aba "Legacy" |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | mesmos valores acima, se ainda existirem na Vercel |

## Muda para o banco novo (segredo, você copia do painel)

| Variável | Onde pegar |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | painel do `sra-luck-app` → Settings → API Keys → `service_role` (aba "Legacy") |

## Manter EXATAMENTE os valores de hoje (copiar do projeto antigo da Vercel)

- `CLIENTE_SESSION_SECRET` — **crítica**: também cifra as credenciais de integração gravadas no banco
  (`integracoes_credenciais`). Se mudar, as credenciais copiadas na virada não abrem e as clientes perdem a sessão.
- `LOG_PSEUDONYM_KEY`, `CRON_SECRET`, `NOTIFICACOES_CRON_SECRET`, `DEV_CONSOLE_SERVICE_TOKEN`.
- `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, `WEB_PUSH_VAPID_SUBJECT`, `FCM_SERVICE_ACCOUNT_JSON`
  (se mudar, as notificações já ativadas nos celulares param).
- Integrações, se estiverem na Vercel: `RD_*`, `CONTA_AZUL_*`, `MERCADO_PAGO_*`, `*_WEBHOOK_SECRET`
  (BRB, BB, Santander, Sicredi, Efí), `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_PROMPT`.
- Opcionais: `PUBLIC_APP_URL`, `NOTIFICACOES_APP_URL`, `VITE_GOOGLE_REVIEW_URL`, `VITE_POSTHOG_*`,
  `CONTA_AZUL_PREVIEW_PERMITIDO`, `CONTA_AZUL_PRODUCAO_PERMITIDA`.

## No banco novo (cofre do Supabase), na virada

```sql
select vault.create_secret('<mesmo valor do CRON_SECRET da Vercel>', 'sra_luck_cron_secret');
select vault.create_secret('https://<endereço do app na Vercel>', 'sra_luck_app_url');
```

Depois ligar as rotinas (`05_cron.sql` explica como). Configurar também Authentication → URL Configuration
(URL do site e redirecionamentos) com o endereço do app.

## Situação em 08/12/2026 (Vercel nova: time `gui7777777`, projeto `sra-luck-react`)

Já cadastradas: `VITE_SUPABASE_URL`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_APP_URL` e `NOTIFICACOES_APP_URL` (`https://sra-luck-react-ruby.vercel.app`),
`VITE_POSTHOG_PRODUCTION_HOSTS`, e os segredos novos `CRON_SECRET`, `NOTIFICACOES_CRON_SECRET`, `LOG_PSEUDONYM_KEY`,
`DEV_CONSOLE_SERVICE_TOKEN` (este vai também no Dev Console como `SRA_LUCK_PREVIEW_SERVICE_TOKEN`).
Cofre do Supabase novo: `sra_luck_cron_secret` (= `CRON_SECRET`) e `sra_luck_app_url` já criados.
Faltam (usuário): `SUPABASE_SERVICE_ROLE_KEY` e as que vêm da Vercel antiga (lista acima).

## Decisão do usuário (08/12/2026): nada da Vercel antiga, tudo novo

Gerados e cadastrados também: `CLIENTE_SESSION_SECRET`, `WEB_PUSH_VAPID_PUBLIC_KEY`/`_PRIVATE_KEY`/`_SUBJECT`,
`RD_WEBHOOK_SECRET`, `RD_REDIRECT_URI`, `CONTA_AZUL_REDIRECT_URI`.
Consequências: as credenciais de integração do banco antigo não abrem com a chave nova (cadastrar de novo pelo Admin
→ Integrações ou pelas variáveis); as clientes entram de novo no app e reativam as notificações.
Faltam (usuário): `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `RD_CLIENT_ID`/`RD_CLIENT_SECRET`,
`CONTA_AZUL_CLIENT_ID`/`_SECRET`, `MERCADO_PAGO_ACCESS_TOKEN`/`_WEBHOOK_SECRET`, `FCM_SERVICE_ACCOUNT_JSON` (se usar Android).
