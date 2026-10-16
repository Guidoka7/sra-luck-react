/**
 * Canal Firebase Cloud Messaging HTTP v1 da Sra. Luck.
 *
 * - Usa credenciais de conta de serviço SOMENTE no backend (FCM_SERVICE_ACCOUNT_JSON).
 * - JWT OAuth2 com RS256/WebCrypto; token de acesso em cache até ~5 min antes do vencimento.
 * - Reutiliza os avisos e destino dos canais Web Push (sem disparar duas notificações no mesmo canal).
 * - Recusa SSRF: endpoints Google são constantes, project_id rigorosamente validado.
 */
import type { Env } from "./supabase";
import { obterCredencial, obterCredencialParaValidacao } from "./integrations-credenciais";
import { createServiceSupabaseClient } from "./supabase";
import type { WebPushPayload, WebPushResultado } from "./web-push-sender";
import { definirBotoesAndroid } from "./android-notification-actions";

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

let accessTokenCache: { project: string; email: string; fingerprint: string; accessToken: string; expiresAt: number } | null = null;

export function fcmHabilitado(env: Env): boolean {
  return Boolean(contaServico(env));
}

export function contaServico(env: Env): ContaServico | null {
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
  const fingerprint = await fingerprintFCM(conta);
  if (accessTokenCache &&
    accessTokenCache.project === conta.project_id &&
    accessTokenCache.email === conta.client_email && accessTokenCache.fingerprint === fingerprint &&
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
    fingerprint,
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
export async function enviarFCMParaCliente(env: Env, db: Db, clienteId: string, payload: WebPushPayload): Promise<ResultadoFCM> {
  const conta = await carregarContaFCM(env);
  const resultado = resultadoFCMVazio(Boolean(conta));
  if (!conta) return resultado; // Web Push continua funcionando sem Firebase.

  const { data, error } = await db.from("android_push_tokens")
    .select("id,token,device_key").eq("cliente_id", clienteId).limit(25);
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
    // O sufixo -a2 é anunciado apenas por APKs capazes de renderizar ações.
    // Tokens antigos continuam recebendo notification+data (legado), em vez de
    // perderem avisos quando o backend for atualizado antes do aplicativo.
    const acoesNativas = String(dispositivo.device_key ?? "").endsWith("-a2");
    const dados = {
      title: String(payload.title ?? "Sra. Luck").slice(0, 140),
      body: String(payload.body ?? "").slice(0, 2000),
      tipo: String(payload.tipo ?? "").slice(0, 80),
      destino: String(payload.destino ?? "agenda").slice(0, 40),
      notificationId: String(payload.notificationId ?? ""),
      url: String(payload.url ?? "/agenda"),
      installmentId: String(payload.installmentId ?? ""),
      action: String(payload.action ?? ""),
      tag: String(payload.tag ?? "sra-luck-notificacao"),
      buttons: JSON.stringify(definirBotoesAndroid(payload.tipo, payload.destino, payload.installmentId)),
    };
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
              // Data-only entrega em onMessageReceived tanto aberto quanto em
              // segundo plano, onde o app gera os botões com NotificationCompat.
              // O legado continua usando a notificação automática do Android.
              ...(!acoesNativas ? { notification: { title: payload.title, body: payload.body } } : {}),
              data: dados,
              android: {
                priority: "HIGH",
                ttl: "86400s",
                ...(!acoesNativas ? {
                  notification: {
                    channel_id: "sra_luck_avisos",
                    visibility: "PRIVATE",
                    tag: payload.tag || payload.notificationId || "sra-luck-notificacao",
                  },
                } : {}),
              },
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
        await db.from("android_push_tokens").delete().eq("id", dispositivo.id).eq("cliente_id", clienteId);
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


/** A mesma credencial cifrada da integração web_push abastece o envio nativo. */
export async function carregarContaFCM(env: Env, paraValidacao = false): Promise<ContaServico | null> {
  const ler = paraValidacao ? obterCredencialParaValidacao : obterCredencial;
  const raw = await ler(env, "web_push", "fcm_service_account_json");
  return contaServico({ ...env, FCM_SERVICE_ACCOUNT_JSON: raw || undefined });
}
export async function fcmDisponivel(env: Env): Promise<boolean> { return Boolean(await carregarContaFCM(env)); }
export async function fingerprintFCM(conta: ContaServico): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([conta.project_id, conta.client_email, conta.private_key]));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
/** OAuth real, sem disparar mensagem nem criar outro template ou fila. */
export async function validarContaFCM(conta: ContaServico): Promise<void> { await oauthToken(conta); }
