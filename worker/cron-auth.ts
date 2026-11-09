/**
 * Autorização das rotinas agendadas (/api/cron/* e /api/internal/notificacoes/despachar).
 *
 * Fail-closed: só três credenciais abrem a rotina, e nunca o User-Agent (SL-10, auditoria de
 * 06/11/2026: sem CRON_SECRET, quem imitasse o User-Agent do Vercel Cron disparava cobranças,
 * push, sincronização com RD/Conta Azul e chamadas ao Gemini).
 *   1. "Authorization: Bearer <CRON_SECRET>": Vercel Cron (envia sozinho quando a variável existe)
 *      e Coolify (server/run-cron.mjs mensagem-do-dia);
 *   2. "x-notificacoes-cron-secret: <NOTIFICACOES_CRON_SECRET>": Coolify
 *      (server/run-cron.mjs notificacoes-financeiras);
 *   3. "Authorization: Bearer <segredo do cofre>": pg_cron/pg_net do Supabase (migrations 091, 093,
 *      118, 120, 125, 126 e 142). O CRON_SECRET da hospedagem já foi diferente do cofre
 *      (sra_luck_cron_secret), então o banco confirma o token pela RPC integracoes_cron_autorizado
 *      (migration 117) e o segredo nunca sai do cofre.
 * Sem CRON_SECRET configurado, o pedido que não passou por 2 ou 3 recebe 503 (configuração
 * ausente), nunca acesso. Comparações em tempo constante.
 */
import { createServiceSupabaseClient, type Env } from "./supabase";

type RpcDb = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/** Comparação em tempo constante (o tempo de resposta não revela quantos caracteres batem). */
export function segredosIguais(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

function tokenBearer(request: Request) {
  return request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
}

/** Credenciais da hospedagem: Bearer CRON_SECRET ou o segredo interno das notificações. Nunca o User-Agent. */
export function rotinaAutorizada(request: Request, env: Env) {
  const cronSecret = env.CRON_SECRET?.trim();
  const token = tokenBearer(request);
  if (cronSecret && token && segredosIguais(token, cronSecret)) return true;
  const interno = env.NOTIFICACOES_CRON_SECRET?.trim();
  const cabecalho = request.headers.get("x-notificacoes-cron-secret")?.trim() ?? "";
  return Boolean(interno && cabecalho && segredosIguais(cabecalho, interno));
}

export async function cronAutorizadoPeloBanco(request: Request, env: Env, db?: RpcDb) {
  const token = tokenBearer(request);
  if (token.length < 32) return false;
  try {
    const { data, error } = await (db ?? createServiceSupabaseClient(env)).rpc("integracoes_cron_autorizado", { p_token: token });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Cron da hospedagem (CRON_SECRET ou segredo interno) ou pg_cron do banco (cofre). */
export async function rotinaAgendadaAutorizada(request: Request, env: Env, db?: RpcDb) {
  return rotinaAutorizada(request, env) || cronAutorizadoPeloBanco(request, env, db);
}

export const MENSAGEM_CRON_SECRET_AUSENTE = "Rotina agendada indisponível: o CRON_SECRET não está configurado neste ambiente.";

/**
 * Portão das rotinas agendadas: null quando autorizada; senão a resposta de recusa.
 * 503 quando o CRON_SECRET não existe (o aviso no log não traz segredo nem cabeçalho); 401 nos demais casos.
 */
export async function recusaRotinaAgendada(request: Request, env: Env, db?: RpcDb): Promise<Response | null> {
  if (await rotinaAgendadaAutorizada(request, env, db)) return null;
  const semSegredo = !env.CRON_SECRET?.trim();
  if (semSegredo) console.warn(`[cron] ${new URL(request.url).pathname} recusada: CRON_SECRET não configurado (fail-closed).`);
  return new Response(JSON.stringify({ erro: semSegredo ? MENSAGEM_CRON_SECRET_AUSENTE : "Rotina não autorizada." }), {
    status: semSegredo ? 503 : 401,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
