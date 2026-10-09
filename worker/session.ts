const COOKIE_NAME = "cliente_session";
const ADMIN_COOKIE_NAME = "admin_session";
const STAFF_COOKIE_NAME = "staff_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const ADMIN_MAX_AGE_SECONDS = 60 * 60 * 8;
const STAFF_MAX_AGE_SECONDS = 60 * 60 * 12;

function base64urlEncode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64urlDecode(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

// Versão da chave de cada público. Subir um número encerra todas as sessões daquele
// público no próximo deploy, sem trocar CLIENTE_SESSION_SECRET (que também deriva a
// cifra das credenciais das integrações).
const VERSAO_CHAVE_SESSAO = { cliente: 1, admin: 1, equipe: 1 } as const;
export type PublicoSessao = keyof typeof VERSAO_CHAVE_SESSAO;

async function hmac(data: string, chave: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", chave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}

function bytesParaBase64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Chave de assinatura de um público, derivada do segredo mestre. Cliente, admin e
 * equipe assinam com chaves diferentes, e nenhuma delas é o segredo bruto que assina
 * o state do OAuth e as chaves de limite de tentativas.
 */
export function chaveSessao(secret: string, publico: PublicoSessao): Promise<Uint8Array<ArrayBuffer>> {
  return hmac(`sra-luck:sessao:${publico}:v${VERSAO_CHAVE_SESSAO[publico]}`, new TextEncoder().encode(secret));
}

async function assinarPayload(payload: Record<string, unknown>, secret: string, publico: PublicoSessao): Promise<string> {
  const payloadStr = base64urlEncode(JSON.stringify(payload));
  return `${payloadStr}.${bytesParaBase64url(await hmac(payloadStr, await chaveSessao(secret, publico)))}`;
}

async function verificarPayload<T extends object>(token: string | null | undefined, secret: string, publico: PublicoSessao, maxAgeSeconds: number): Promise<T | null> {
  if (!token || token.length > 8192) return null;
  const partes = token.split(".");
  if (partes.length !== 2) return null;
  const [payloadStr, signature] = partes;
  if (!payloadStr || !signature) return null;
  const expected = bytesParaBase64url(await hmac(payloadStr, await chaveSessao(secret, publico)));
  if (expected.length !== signature.length) return null;
  const expectedBytes = new TextEncoder().encode(expected);
  const actualBytes = new TextEncoder().encode(signature);
  let mismatch = 0;
  for (let i = 0; i < expectedBytes.length; i++) mismatch |= expectedBytes[i] ^ actualBytes[i];
  if (mismatch !== 0) return null;
  try {
    const payload = JSON.parse(base64urlDecode(payloadStr)) as T & { iat?: number };
    const agora = Date.now();
    if (!Number.isFinite(payload.iat) || payload.iat! <= 0) return null;
    if (payload.iat! > agora + 5 * 60 * 1000) return null;
    if (agora - payload.iat! > maxAgeSeconds * 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface ClienteSessionPayload {
  clienteId: string;
  iat: number;
}

export interface AdminSessionPayload {
  adminId: string;
  iat: number;
}

export interface StaffSessionPayload {
  staffId: string;
  authUserId: string;
  role: "vendedora" | "sdr" | "financeiro" | "gestao" | "administrativo";
  iat: number;
}

export async function criarTokenSessao(clienteId: string, secret: string): Promise<string> {
  return assinarPayload({ clienteId, iat: Date.now() }, secret, "cliente");
}

export async function verificarTokenSessao(token: string | null | undefined, secret: string): Promise<ClienteSessionPayload | null> {
  const payload = await verificarPayload<ClienteSessionPayload>(token, secret, "cliente", MAX_AGE_SECONDS);
  return payload?.clienteId ? payload : null;
}

export async function criarTokenAdmin(adminId: string, secret: string): Promise<string> {
  return assinarPayload({ adminId, iat: Date.now() }, secret, "admin");
}

export async function verificarTokenAdmin(token: string | null | undefined, secret: string): Promise<AdminSessionPayload | null> {
  const payload = await verificarPayload<AdminSessionPayload>(token, secret, "admin", ADMIN_MAX_AGE_SECONDS);
  return payload?.adminId ? payload : null;
}

export async function criarTokenStaff(staffId: string, authUserId: string, role: StaffSessionPayload["role"], secret: string): Promise<string> {
  return assinarPayload({ staffId, authUserId, role, iat: Date.now() }, secret, "equipe");
}

export async function verificarTokenStaff(token: string | null | undefined, secret: string): Promise<StaffSessionPayload | null> {
  const payload = await verificarPayload<StaffSessionPayload>(token, secret, "equipe", STAFF_MAX_AGE_SECONDS);
  return payload?.staffId && payload?.authUserId && payload?.role ? payload : null;
}

export function getCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

export function setSessionCookie(token: string, secure: boolean): string {
  return `${COOKIE_NAME}=${token}; Max-Age=${MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(secure: boolean): string {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function setAdminSessionCookie(token: string, secure: boolean): string {
  return `${ADMIN_COOKIE_NAME}=${token}; Max-Age=${ADMIN_MAX_AGE_SECONDS}; Path=/api/admin; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearAdminSessionCookie(secure: boolean): string {
  return `${ADMIN_COOKIE_NAME}=; Max-Age=0; Path=/api/admin; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function setStaffSessionCookie(token: string, secure: boolean): string {
  return `${STAFF_COOKIE_NAME}=${token}; Max-Age=${STAFF_MAX_AGE_SECONDS}; Path=/api/equipe; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearStaffSessionCookie(secure: boolean): string {
  return `${STAFF_COOKIE_NAME}=; Max-Age=0; Path=/api/equipe; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export { COOKIE_NAME, ADMIN_COOKIE_NAME, STAFF_COOKIE_NAME, MAX_AGE_SECONDS, ADMIN_MAX_AGE_SECONDS, STAFF_MAX_AGE_SECONDS };
