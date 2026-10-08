import worker from "../worker/index";
import type { Env } from "../worker/supabase";
import { authorizeDevConsoleRequest } from "../worker/dev-console-auth";
import { ASSET_LINKS_PATH, androidAssetLinks } from "../worker/android-asset-links";

function firstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

function canonicalProductionOrigin(request: Request): string {
  const explicit = firstEnv("PUBLIC_APP_URL", "NOTIFICACOES_APP_URL");
  if (explicit) {
    try {
      const url = new URL(explicit.startsWith("http") ? explicit : `https://${explicit}`);
      if (url.protocol === "https:") return url.origin;
    } catch {}
  }

  const vercelProductionUrl = firstEnv("VERCEL_PROJECT_PRODUCTION_URL");
  if (vercelProductionUrl) {
    try {
      const url = new URL(vercelProductionUrl.startsWith("http") ? vercelProductionUrl : `https://${vercelProductionUrl}`);
      if (url.protocol === "https:") return url.origin;
    } catch {}
  }

  return new URL(request.url).origin;
}

function buildEnv(request: Request): Env {
  return {
    SUPABASE_URL: firstEnv("SUPABASE_URL", "VITE_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"),
    SUPABASE_SERVICE_ROLE_KEY: firstEnv("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY"),
    CLIENTE_SESSION_SECRET: firstEnv("CLIENTE_SESSION_SECRET"),
    LOG_PSEUDONYM_KEY: firstEnv("LOG_PSEUDONYM_KEY"),
    NOTIFICACOES_CRON_SECRET: firstEnv("NOTIFICACOES_CRON_SECRET"),
    DEV_CONSOLE_SERVICE_TOKEN: firstEnv("DEV_CONSOLE_SERVICE_TOKEN"),
    VERCEL_ENV: firstEnv("VERCEL_ENV"),
    CONTA_AZUL_PREVIEW_PERMITIDO: firstEnv("CONTA_AZUL_PREVIEW_PERMITIDO"),
    CONTA_AZUL_PRODUCAO_PERMITIDA: firstEnv("CONTA_AZUL_PRODUCAO_PERMITIDA"),

    WEB_PUSH_VAPID_PUBLIC_KEY: firstEnv("WEB_PUSH_VAPID_PUBLIC_KEY"),
    WEB_PUSH_VAPID_PRIVATE_KEY: firstEnv("WEB_PUSH_VAPID_PRIVATE_KEY"),
    WEB_PUSH_VAPID_SUBJECT: firstEnv("WEB_PUSH_VAPID_SUBJECT"),

    RD_WEBHOOK_SECRET: firstEnv("RD_WEBHOOK_SECRET"),
    RD_API_ACCESS_TOKEN: firstEnv("RD_API_ACCESS_TOKEN"),
    RD_CLIENT_ID: firstEnv("RD_CLIENT_ID"),
    RD_CLIENT_SECRET: firstEnv("RD_CLIENT_SECRET"),
    RD_REDIRECT_URI: firstEnv("RD_REDIRECT_URI"),
    RD_ACCESS_TOKEN: firstEnv("RD_ACCESS_TOKEN"),
    RD_REFRESH_TOKEN: firstEnv("RD_REFRESH_TOKEN"),
    RD_TOKEN_EXPIRES_AT: firstEnv("RD_TOKEN_EXPIRES_AT"),

    CONTA_AZUL_CLIENT_ID: firstEnv("CONTA_AZUL_CLIENT_ID"),
    CONTA_AZUL_CLIENT_SECRET: firstEnv("CONTA_AZUL_CLIENT_SECRET"),
    CONTA_AZUL_ACCESS_TOKEN: firstEnv("CONTA_AZUL_ACCESS_TOKEN"),
    CONTA_AZUL_REFRESH_TOKEN: firstEnv("CONTA_AZUL_REFRESH_TOKEN"),
    CONTA_AZUL_REDIRECT_URI: firstEnv("CONTA_AZUL_REDIRECT_URI"),
    MERCADO_PAGO_ACCESS_TOKEN: firstEnv("MERCADO_PAGO_ACCESS_TOKEN"),
    MERCADO_PAGO_WEBHOOK_SECRET: firstEnv("MERCADO_PAGO_WEBHOOK_SECRET"),
    PUBLIC_APP_URL: firstEnv("PUBLIC_APP_URL", "NOTIFICACOES_APP_URL") ?? new URL(request.url).origin,
    BRB_WEBHOOK_SECRET: firstEnv("BRB_WEBHOOK_SECRET"),
    BB_WEBHOOK_SECRET: firstEnv("BB_WEBHOOK_SECRET"),
    SANTANDER_WEBHOOK_SECRET: firstEnv("SANTANDER_WEBHOOK_SECRET"),
    SICREDI_WEBHOOK_SECRET: firstEnv("SICREDI_WEBHOOK_SECRET"),
    EFI_WEBHOOK_SECRET: firstEnv("EFI_WEBHOOK_SECRET"),

    GEMINI_API_KEY: firstEnv("GEMINI_API_KEY"),
    GEMINI_MODEL: firstEnv("GEMINI_MODEL"),
    GEMINI_PROMPT: firstEnv("GEMINI_PROMPT"),
    CRON_SECRET: firstEnv("CRON_SECRET"),
  };
}

export async function handleRequest(request: Request, context?: { waitUntil?: (p: Promise<unknown>) => void }) {
  const url = new URL(request.url);

  if (request.method === "GET" && url.pathname === "/api/pwa/origin") {
    return Response.json(
      { origin: canonicalProductionOrigin(request) },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      },
    );
  }

  // App Android (Play Store): associação do domínio com o pacote assinado.
  if (request.method === "GET" && url.pathname === ASSET_LINKS_PATH) {
    return androidAssetLinks({
      packageId: firstEnv("ANDROID_TWA_PACKAGE_ID"),
      fingerprints: firstEnv("ANDROID_TWA_SHA256_FINGERPRINTS"),
    });
  }

  // This adapter runs only on Vercel, which overwrites X-Forwarded-For.
  // Do not trust a client-supplied Cloudflare header on this deployment.
  const headers = new Headers(request.headers);
  headers.delete("cf-connecting-ip");
  headers.delete("x-real-ip");
  const trustedRequest = new Request(request, { headers });
  const env = buildEnv(trustedRequest);

  // O Dev Console nunca recebe um cookie administrativo real do Sra. Luck.
  // O adapter valida o segredo M2M e cria uma sessão técnica efêmera apenas
  // para consultas explicitamente permitidas; o header secreto é removido
  // antes de entregar a requisição ao Worker.
  const authorizedRequest = await authorizeDevConsoleRequest(trustedRequest, env);
  if (authorizedRequest instanceof Response) return authorizedRequest;

  return worker.fetch(authorizedRequest, env, context);
}
