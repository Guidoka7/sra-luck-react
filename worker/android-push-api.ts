/**
 * Registro independente de dispositivos Android e iOS no FCM.
 * Autoriza cada operação pela sessão HTTP-only da cliente e restringe a
 * origem ao próprio backend. Não substitui login nem aceita clienteId do body.
 */
import { getCookie, verificarTokenSessao } from "./session";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { fcmHabilitado } from "./android-fcm-sender";

const DEVICE_KEY_RE = /^[a-f0-9]{8}-[a-f0-9-]{16,120}$/i;
const TOKEN_RE = /^[A-Za-z0-9_:.-]{32,4096}$/;
const PATH_PREFIX_ANDROID = "/api/cliente/push/android/";
const PATH_PREFIX_IOS = "/api/cliente/push/ios/";
const TABLES = {
  android: "android_push_tokens",
  ios: "ios_push_tokens",
} as const;

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function origemValida(request: Request): boolean {
  const requestOrigin = new URL(request.url).origin;
  const origin = request.headers.get("Origin");
  return !origin || origin === requestOrigin;
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("Content-Length") ?? 0) > 8192) return null;
  const body = await request.text();
  if (body.length > 8192) return null;
  try {
    const value = JSON.parse(body);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* invalid JSON */ }
  return null;
}

export async function nativePushApi(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const platform = url.pathname.startsWith(PATH_PREFIX_ANDROID) ? "android"
    : url.pathname.startsWith(PATH_PREFIX_IOS) ? "ios" : null;
  if (!platform) return null;
  const table = TABLES[platform];
  const PATH_PREFIX = platform === "ios" ? PATH_PREFIX_IOS : PATH_PREFIX_ANDROID;
  // O APNs exige chaves e capacidades Apple. Nunca anunciar iOS ativo
  // somente porque a chave de servidor FCM/Android já está configurada.
  const deliveryReady = () => fcmHabilitado(env) &&
    (platform !== "ios" || env.IOS_APNS_CONFIGURED === "true");

  if (!env.CLIENTE_SESSION_SECRET || !env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_URL) {
    return response({ erro: "Serviço temporariamente indisponível." }, 503);
  }
  const session = await verificarTokenSessao(getCookie(request, "cliente_session"), env.CLIENTE_SESSION_SECRET);
  if (!session?.clienteId) return response({ erro: "Sessão expirada." }, 401);
  if (["POST", "DELETE"].includes(request.method) && !origemValida(request)) {
    return response({ erro: "Origem não autorizada." }, 403);
  }
  const db = createServiceSupabaseClient(env);

  if (url.pathname === `${PATH_PREFIX}status` && request.method === "GET") {
    const deviceKey = url.searchParams.get("deviceKey") ?? "";
    if (!DEVICE_KEY_RE.test(deviceKey)) return response({ erro: "Dispositivo inválido." }, 400);
    const { data, error } = await db.from(table)
      .select("id").eq("cliente_id", session.clienteId).eq("device_key", deviceKey).limit(1);
    if (error) return response({ erro: "Não foi possível consultar o dispositivo." }, 503);
    return response({ registered: Boolean(data?.length), deliveryConfigured: Boolean(data?.length) && deliveryReady() });
  }

  if (url.pathname === `${PATH_PREFIX}register` && request.method === "POST") {
    const body = await readJson(request);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const deviceKey = typeof body?.deviceKey === "string" ? body.deviceKey.trim() : "";
    if (!TOKEN_RE.test(token) || !DEVICE_KEY_RE.test(deviceKey)) {
      return response({ erro: "Identificação do dispositivo inválida." }, 400);
    }

    const { data: existente, error: lookupError } = await db.from(table)
      .select("id,cliente_id").eq("token", token).maybeSingle();
    if (lookupError) return response({ erro: "Não foi possível validar o aparelho." }, 503);
    if (existente && existente.cliente_id !== session.clienteId) {
      // Não migrar a identidade de uma cliente para outra por mera posse de um
      // token. Em aparelhos compartilhados o logout exclui o vínculo anterior.
      return response({ erro: "Este aparelho já está vinculado a outra sessão." }, 409);
    }

    const values = {
      token,
      cliente_id: session.clienteId,
      device_key: deviceKey,
      updated_at: new Date().toISOString(),
    };
    const result = existente
      ? await db.from(table).update(values).eq("id", existente.id).eq("cliente_id", session.clienteId)
      : await db.from(table).insert(values);
    if (result.error?.code === "23505") return response({ erro: "Este dispositivo já está registrado." }, 409);
    if (result.error) return response({ erro: "Não foi possível registrar notificações." }, 503);

    // Na rotação de token, remover APENAS os tokens antigos desta mesma
    // cliente + dispositivo; nunca mexer nas inscrições de outra conta.
    const { error: cleanupError } = await db.from(table)
      .delete().eq("cliente_id", session.clienteId).eq("device_key", deviceKey).neq("token", token);
    if (cleanupError) return response({ erro: "Dispositivo registrado, mas limpeza pendente." }, 503);
    return response({ registered: true, deliveryConfigured: deliveryReady() });
  }

  if (url.pathname === `${PATH_PREFIX}unregister` && request.method === "POST") {
    const body = await readJson(request);
    const deviceKey = typeof body?.deviceKey === "string" ? body.deviceKey : "";
    if (!DEVICE_KEY_RE.test(deviceKey)) return response({ erro: "Dispositivo inválido." }, 400);
    const { error } = await db.from(table)
      .delete().eq("cliente_id", session.clienteId).eq("device_key", deviceKey);
    if (error) return response({ erro: "Não foi possível desvincular o aparelho." }, 503);
    return response({ ok: true });
  }
  return response({ erro: "Método não permitido." }, 405);
}

/** Alias preservado para integrações que ainda importam o módulo Android. */
export const androidPushApi = nativePushApi;
