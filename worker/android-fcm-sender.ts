/**
 * Canal Firebase Cloud Messaging HTTP v1 da Sra. Luck.
 *
 * - Usa credenciais de conta de serviço SOMENTE no backend (FCM_SERVICE_ACCOUNT_JSON).
 * - JWT OAuth2 com RS256/WebCrypto; token de acesso em cache até ~5 min antes do vencimento.
 * - Reutiliza os avisos e destino dos canais Web Push (sem disparar duas notificações no mesmo canal).
 * - Recusa SSRF: endpoints Google são constantes, project_id rigorosamente validado.
 */
import type { Env } from "./supabase";
import { createServiceSupabaseClient } from "./supabase";
import type { WebPushPayload, WebPushResultado } from "./web-push-sender";

type Db = ReturnType<typeof createServiceSupabaseClient>;
interface ContaServico {
  type: "service_account";
  project_id: string;
  client_email: string;
  private_key: string;
}
const PROJECT_ID = /^[a-z][a-z0-9-]{4,29}$/;
const SERVICE_EMAIL = /^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/;
const BASE64URL = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const codificar = (str: string) => BASE64URL(new TextEncoder().encode(str));

let accessTokenCache: { project: string; email: string; accessToken: string; expiresAt: number } | null = null;

export function fcmHabilitado(env: Env): boolean {
  return Boolean(contaServico(env));
}

function contaServico(env: Env): ContaServico | null {
  try {
    if (!env.FCM_SERVICE_ACCOUNT_JSON) return null;
    const obj = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON) as Partial<ContaServico>;
    if (
      obj.type !== "service_account" ||
      !PROJECT_ID.test(String(obj.project_id ?? "")) ||
      !SERVICE_EMAIL.test(String(obj.client_email ?? "")) ||
      typeof obj.private_key !== "string" ||
      !obj.private_key.includes("-----BEGIN PRIVATE KEY-----")
    ) return null;
    return obj as ContaServico;
  } catch {
    return null;
  }
}

async function oauthToken(conta: ContaServico): Promise<string> {
  const agora = Date.now();
  if (accessTokenCache &&
    accessTokenCache.project === conta.project_id &&
    accessTokenCache.email === conta.client_email &&
    accessTokenCache.expiresAt > agora + 300_000) return accessTokenCache.accessToken;

  const header = codificar(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const nowSeconds = Math.floor(agora / 1000);
  const claims = codificar(JSON.stringify({
    iss: conta.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: nowSeconds,
    exp: nowSeconds + 3500,
  }));
  const bytes = conta.private_key
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const der = Uint8Array.from(atob(bytes), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const body = `${header}.${claims}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(body));
  const jwt = `${body}.${BASE64URL(new Uint8Array(signature))}`;
  const params = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: jwt,
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`FCM OAuth HTTP ${response.status}`);
  const payload = await response.json() as { access_token?: string; expires_in?: number };
  if (!payload.access_token || !Number.isFinite(payload.expires_in)) throw new Error("FCM OAuth incompleto");
  accessTokenCache = {
    project: conta.project_id,
    email: conta.client_email,
    accessToken: payload.access_token,
    expiresAt: agora + Math.max(60, Math.min(payload.expires_in!, 3600)) * 1000,
  };
  return payload.access_token;
}

type ResultadoFCM = WebPushResultado;

export function resultadoFCMVazio(configurado: boolean): ResultadoFCM {
  return { configurado, assinaturas: 0, enviadas: 0, falhas: 0, removidas: 0, erros: [] };
}

/** Remover token somente quando o FCM confirmar que ele foi revogado.
 * HTTP 404 também pode significar projeto incorreto: NÃO excluir nesse caso. */
export function erroTokenExpirado(status: number, body: unknown): boolean {
  if (status !== 404 && status !== 400) return false;
  const error = (body as { error?: { details?: Array<{ errorCode?: string }> } })?.error;
  return error?.details?.some((item) => item.errorCode === "UNREGISTERED") === true;
}

/**
 * Resultado reutiliza o contrato de contagem de WebPush, para o despacho
 * atual agregar canais sem mudar o modelo de logs.
 */
export async function enviarFCMParaCliente(
  env: Env, db: Db, clienteId: string, payload: WebPushPayload,
  plataforma: "android" | "ios" = "android",
): Promise<ResultadoFCM> {
  const conta = contaServico(env);
  const habilitado = Boolean(conta) && (plataforma !== "ios" || env.IOS_APNS_CONFIGURED === "true");
  const resultado = resultadoFCMVazio(habilitado);
  if (!habilitado || !conta) return resultado; // Web Push/Android não dependem do APNs.

  // A tabela e o payload são definidos por enum controlado, nunca por entrada do usuário.
  const table = plataforma === "ios" ? "ios_push_tokens" : "android_push_tokens";
  const { data, error } = await db.from(table)
    .select("id,token").eq("cliente_id", clienteId).limit(25);
  if (error) {
    resultado.falhas++;
    resultado.erros.push("Falha ao consultar dispositivos Android.");
    return resultado;
  }
  resultado.assinaturas = data?.length ?? 0;
  if (!resultado.assinaturas) return resultado;

  let bearer: string;
  try {
    bearer = await oauthToken(conta);
  } catch {
    resultado.falhas += resultado.assinaturas;
    resultado.erros.push("Não foi possível autenticar envio FCM.");
    return resultado;
  }

  for (const dispositivo of data ?? []) {
    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${conta.project_id}/messages:send`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: `Bearer ${bearer}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify({
            message: {
              token: dispositivo.token,
              notification: {
                // Não exibir procedimentos, cobrança ou dados sensíveis
                // na tela bloqueada de um iPhone.
                title: plataforma === "ios" ? "Sra. Luck" : payload.title.slice(0, 140),
                body: plataforma === "ios"
                  ? "Você tem um novo aviso. Abra o aplicativo para conferir."
                  : payload.body.slice(0, 400),
              },
              data: {
                destino: String(payload.destino ?? "agenda").slice(0, 40),
                notificationId: String(payload.notificationId ?? ""),
                url: String(payload.url ?? "/agenda").slice(0, 180),
              },
              ...(plataforma === "android" ? {
                android: {
                  priority: "HIGH",
                  ttl: "86400s",
                  notification: { channel_id: "sra_luck_avisos", visibility: "PRIVATE" },
                },
              } : {
                apns: {
                  headers: { "apns-priority": "10", "apns-push-type": "alert" },
                  payload: { aps: { sound: "default", "thread-id": "sra-luck-avisos" } },
                },
              }),
            },
          }),
        },
      );
      if (response.ok) {
        resultado.enviadas++;
        continue;
      }
      const body = await response.json().catch(() => ({}));
      if (erroTokenExpirado(response.status, body)) {
        await db.from(table).delete().eq("id", dispositivo.id).eq("cliente_id", clienteId);
        resultado.removidas++;
        continue;
      }
      resultado.falhas++;
      resultado.erros.push(`FCM HTTP ${response.status}`);
    } catch {
      resultado.falhas++;
      resultado.erros.push("Não foi possível entregar aviso Android.");
    }
  }
  return resultado;
}

/** iPhone: nunca tenta enviar enquanto APNs não tiver sido homologado. */
export function enviarFCMParaIOS(env: Env, db: Db, clienteId: string, payload: WebPushPayload): Promise<ResultadoFCM> {
  return enviarFCMParaCliente(env, db, clienteId, payload, "ios");
}
