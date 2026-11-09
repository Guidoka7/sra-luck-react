import { publicError } from "./http-security";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { buscarColaboradorAdminAtivo, PERMISSOES_ADMIN, temPermissaoAdmin } from "./admin-auth";
import { isDevConsoleSyntheticAdminId } from "./dev-console-auth";
import { PERMISSOES_VALIDAS } from "../src/lib/permissoesEquipe";
import {
  clearStaffSessionCookie,
  criarTokenStaff,
  getCookie,
  setStaffSessionCookie,
  verificarTokenAdmin,
  verificarTokenStaff,
  type StaffSessionPayload,
} from "./session";

type Cargo = StaffSessionPayload["role"];
type ColaboradorAtivo = {
  id: string;
  auth_user_id: string;
  nome: string;
  email: string;
  cargo: Cargo;
  ativo: true;
  permissoes: string[];
};

const CARGOS = new Set<Cargo>(["vendedora", "sdr", "financeiro", "gestao", "administrativo"]);
// Catálogo de permissões do painel (fonte única: src/lib/permissoesEquipe.ts).
const PERMISSOES_CONHECIDAS = PERMISSOES_VALIDAS;
const MAX_TENTATIVAS_LOGIN_EQUIPE_IP = 8;
const MAX_TENTATIVAS_LOGIN_EQUIPE_EMAIL = 12;
const JANELA_LOGIN_EQUIPE_SEGUNDOS = 15 * 60;

function json(data: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try { return await request.json(); } catch { return {}; }
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try { return origin === new URL(request.url).origin; } catch { return false; }
}

function jsonGrande(request: Request, maxBytes: number) {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) return false;
  const length = Number(request.headers.get("content-length") || 0);
  return Number.isFinite(length) && length > maxBytes;
}

async function hmacRateLimit(secret: string, material: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(material));
  let binary = "";
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function chavesRateLimitEquipe(request: Request, secret: string, email: string) {
  const ip = request.headers.get("CF-Connecting-IP")?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
  const [ipKey, emailKey] = await Promise.all([
    hmacRateLimit(secret, `staff-login:ip:${ip}`),
    hmacRateLimit(secret, `staff-login:email:${email}`),
  ]);
  return { ipKey, emailKey };
}

function cargoValido(value: unknown): Cargo | null {
  const cargo = String(value ?? "") as Cargo;
  return CARGOS.has(cargo) ? cargo : null;
}

function permissoesValidas(value: unknown): string[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => PERMISSOES_CONHECIDAS.has(item)),
  )].slice(0, 100);
}

const CAMPOS_REVERSIVEIS_COLABORADOR = ["nome", "email", "cargo", "ativo", "permissoes"] as const;

/**
 * Valores anteriores dos campos que o PATCH alterou, no formato aceito por
 * admin_salvar_colaborador_auditado. Usado para desfazer o cadastro quando o
 * login (Supabase Auth) recusa a troca de e-mail/senha depois da RPC.
 */
function valoresAnterioresColaborador(atual: Record<string, unknown>, patch: Record<string, unknown>) {
  const reversao: Record<string, unknown> = {};
  for (const campo of CAMPOS_REVERSIVEIS_COLABORADOR) {
    if (!(campo in patch)) continue;
    const anterior = atual[campo];
    if (campo === "permissoes") reversao.permissoes = Array.isArray(anterior) ? anterior : [];
    else if (campo === "ativo") reversao.ativo = Boolean(anterior);
    else if (typeof anterior === "string" && anterior) reversao[campo] = anterior;
  }
  return reversao;
}

async function staffSessionAtiva(request: Request, env: Env): Promise<{ session: StaffSessionPayload; staff: ColaboradorAtivo } | null> {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  const session = await verificarTokenStaff(getCookie(request, "staff_session"), env.CLIENTE_SESSION_SECRET);
  if (!session) return null;

  const db = createServiceSupabaseClient(env);
  const { data, error } = await db
    .from("colaboradores")
    .select("id,auth_user_id,nome,email,cargo,ativo,permissoes")
    .eq("id", session.staffId)
    .eq("auth_user_id", session.authUserId)
    .maybeSingle();

  if (error) {
    console.error("Falha ao revalidar sessão da equipe:", error);
    return null;
  }
  if (!data || data.ativo !== true) return null;
  const cargo = cargoValido(data.cargo);
  if (!cargo || cargo !== session.role) return null;

  return {
    session,
    staff: {
      id: String(data.id),
      auth_user_id: String(data.auth_user_id),
      nome: String(data.nome),
      email: String(data.email),
      cargo,
      ativo: true,
      permissoes: Array.isArray(data.permissoes) ? data.permissoes.filter((item): item is string => typeof item === "string") : [],
    },
  };
}

async function adminEquipeAutorizado(request: Request, env: Env): Promise<{ adminId: string; colaboradorId: string; cargo: string } | Response> {
  if (!env.CLIENTE_SESSION_SECRET) return json({ erro: "Serviço temporariamente indisponível." }, 503);
  const session = await verificarTokenAdmin(getCookie(request, "admin_session"), env.CLIENTE_SESSION_SECRET);
  if (!session) return json({ erro: "Sessão administrativa expirada." }, 401);

  try {
    const colaborador = await buscarColaboradorAdminAtivo(session.adminId, env);
    if (!colaborador || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.EQUIPE_GERENCIAR)) {
      return json({ erro: "Seu papel não tem permissão para gerenciar a equipe." }, 403);
    }
    return { adminId: session.adminId, colaboradorId: colaborador.id, cargo: colaborador.cargo };
  } catch {
    return json({ erro: "Não foi possível validar sua permissão agora." }, 503);
  }
}

function proximoMes(competencia: string) {
  const date = new Date(`${competencia}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}

export async function staffApi(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const db = createServiceSupabaseClient(env);

  if (path === "/api/equipe/auth" && request.method === "POST") {
    if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
    if (jsonGrande(request, 16_384)) return json({ erro: "Requisição muito grande." }, 413);
    if (!env.CLIENTE_SESSION_SECRET) return json({ erro: "Serviço temporariamente indisponível." }, 503);
    const b = await parseBody(request);
    const email = String(b.email ?? "").trim().toLowerCase();
    const password = String(b.senha ?? "");
    if (!email || !password || email.length > 320 || password.length > 1024) return json({ erro: "E-mail ou senha incorretos." }, 401);

    const { ipKey, emailKey } = await chavesRateLimitEquipe(request, env.CLIENTE_SESSION_SECRET, email);
    const [limiteIp, limiteEmail] = await Promise.all([
      db.rpc("rate_limit_consumir", {
        p_chave: ipKey,
        p_max_tentativas: MAX_TENTATIVAS_LOGIN_EQUIPE_IP,
        p_janela_segundos: JANELA_LOGIN_EQUIPE_SEGUNDOS,
      }),
      db.rpc("rate_limit_consumir", {
        p_chave: emailKey,
        p_max_tentativas: MAX_TENTATIVAS_LOGIN_EQUIPE_EMAIL,
        p_janela_segundos: JANELA_LOGIN_EQUIPE_SEGUNDOS,
      }),
    ]);
    if (limiteIp.error || limiteEmail.error) return json({ erro: "Não foi possível validar o acesso agora." }, 503);
    if (!Boolean(limiteIp.data) || !Boolean(limiteEmail.data)) {
      return json({ erro: "Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente." }, 429);
    }

    const { data: auth, error: authError } = await db.auth.signInWithPassword({ email, password });
    if (authError || !auth.user) {
      return json({ erro: "E-mail ou senha incorretos." }, 401);
    }

    const { data: staff, error } = await db
      .from("colaboradores")
      .select("id,nome,email,cargo,ativo,permissoes")
      .eq("auth_user_id", auth.user.id)
      .maybeSingle();
    const cargo = cargoValido(staff?.cargo);
    if (error || !staff || !staff.ativo || !cargo) {
      return json({ erro: "Seu acesso ao portal da equipe não está ativo." }, 403);
    }


    const token = await criarTokenStaff(String(staff.id), auth.user.id, cargo, env.CLIENTE_SESSION_SECRET);
    const secure = url.protocol === "https:";
    return json({
      ok: true,
      colaborador: { id: staff.id, nome: staff.nome, cargo, permissoes: staff.permissoes ?? [] },
    }, 200, { "Set-Cookie": setStaffSessionCookie(token, secure) });
  }

  if (path === "/api/equipe/session" && request.method === "GET") {
    const active = await staffSessionAtiva(request, env);
    return json(active ? {
      autenticado: true,
      cargo: active.staff.cargo,
      colaboradorId: active.staff.id,
    } : { autenticado: false }, 200);
  }

  if (path === "/api/equipe/logout" && request.method === "POST") {
    if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
    return json({ ok: true }, 200, { "Set-Cookie": clearStaffSessionCookie(url.protocol === "https:") });
  }

  if (path.startsWith("/api/equipe/")) {
    if (["POST", "PATCH", "PUT", "DELETE"].includes(request.method) && jsonGrande(request, 131_072)) {
      return json({ erro: "Requisição muito grande." }, 413);
    }
    const active = await staffSessionAtiva(request, env);
    if (!active) return json({ erro: "Sessão da equipe expirada ou acesso desativado." }, 401);
    const { staff } = active;

    if (path === "/api/equipe/me" && request.method === "GET") {
      const competencia = `${new Date().toISOString().slice(0, 7)}-01`;
      const fimCompetencia = proximoMes(competencia);
      const hoje = new Date().toISOString().slice(0, 10);

      const [commissions, rules, training, progress] = await Promise.all([
        db.from("comissao_eventos").select("id,regra_id,referencia_tipo,referencia_id,base_calculo,valor_comissao,status,competencia,metadata,created_at").eq("colaborador_id", staff.id).gte("competencia", competencia).lt("competencia", fimCompetencia).order("created_at", { ascending: false }),
        db.from("comissao_regras").select("id,cargo,nome,tipo,valor,meta_base,configuracao,ativo,vigencia_inicio,vigencia_fim").eq("cargo", staff.cargo).eq("ativo", true).lte("vigencia_inicio", hoje).order("vigencia_inicio", { ascending: false }),
        db.from("treinamentos").select("id,titulo,descricao,tipo,conteudo_url,conteudo_texto,cargos,obrigatorio,ativo,created_at,updated_at").eq("ativo", true).order("created_at", { ascending: false }),
        db.from("treinamento_progresso").select("treinamento_id,progresso,concluido_em,updated_at").eq("colaborador_id", staff.id),
      ]);

      const queryError = commissions.error ?? rules.error ?? training.error ?? progress.error;
      if (queryError) {
        console.error("Falha ao carregar portal da equipe:", queryError);
        return json({ erro: "Não foi possível carregar os dados da equipe agora." }, 503);
      }

      const regraAtual = (rules.data ?? []).find((item: any) => !item.vigencia_fim || item.vigencia_fim >= hoje) ?? null;
      const allowedTraining = (training.data ?? []).filter((item: any) => {
        const cargos = Array.isArray(item.cargos) ? item.cargos : [];
        return cargos.length === 0 || cargos.includes(staff.cargo);
      });
      const progressMap = new Map((progress.data ?? []).map((item: any) => [item.treinamento_id, item]));
      const events = commissions.data ?? [];
      const validEvents = events.filter((item: any) => item.status !== "cancelada");
      const commissionTotal = validEvents.reduce((sum: number, item: any) => sum + Number(item.valor_comissao ?? 0), 0);
      const basePeriodo = validEvents.reduce((sum: number, item: any) => sum + Number(item.base_calculo ?? 0), 0);

      return json({
        colaborador: {
          id: staff.id,
          nome: staff.nome,
          email: staff.email,
          cargo: staff.cargo,
          permissoes: staff.permissoes,
        },
        regraAtual,
        competencia,
        comissaoPrevista: commissionTotal,
        basePeriodo,
        metricas: {
          eventos: validEvents.length,
          validados: validEvents.filter((item: any) => item.status === "validada").length,
          pagos: validEvents.filter((item: any) => item.status === "paga").length,
        },
        comissoes: events,
        treinamentos: allowedTraining.map((item: any) => ({
          ...item,
          progresso: Number(progressMap.get(item.id)?.progresso ?? 0),
          concluidoEm: progressMap.get(item.id)?.concluido_em ?? null,
        })),
      });
    }

    const trainingMatch = path.match(/^\/api\/equipe\/trainings\/([^/]+)\/progress$/);
    if (trainingMatch && request.method === "PATCH") {
      if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
      const trainingId = decodeURIComponent(trainingMatch[1]);
      const { data: treinamento, error: trainingError } = await db.from("treinamentos").select("id,cargos,ativo").eq("id", trainingId).maybeSingle();
      if (trainingError) return json({ erro: "Não foi possível validar o treinamento." }, 500);
      const cargos = Array.isArray(treinamento?.cargos) ? treinamento.cargos : [];
      if (!treinamento || !treinamento.ativo || (cargos.length > 0 && !cargos.includes(staff.cargo))) return json({ erro: "Treinamento não disponível para seu acesso." }, 403);

      const b = await parseBody(request);
      const value = Math.max(0, Math.min(100, Number(b.progresso ?? 0)));
      if (!Number.isFinite(value)) return json({ erro: "Progresso inválido." }, 400);
      const { data, error } = await db.from("treinamento_progresso").upsert({
        treinamento_id: trainingId,
        colaborador_id: staff.id,
        progresso: value,
        concluido_em: value >= 100 ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      }).select("*").single();
      if (error) return json({ erro: publicError(error) }, 400);
      return json({ progresso: data });
    }

    return null;
  }

  if (path.startsWith("/api/admin/staff")) {
    const autorizacao = await adminEquipeAutorizado(request, env);
    if (autorizacao instanceof Response) return autorizacao;
    const { adminId, colaboradorId: adminColaboradorId, cargo: adminCargo } = autorizacao;
    if (["POST", "PATCH", "DELETE"].includes(request.method) && !sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
    // As RPCs auditadas da equipe identificam o ator pelo auth_user_id (uuid) e
    // não aceitam ator textual. A sessão técnica "dev-console:<ator>" não tem esse
    // vínculo, então a RPC sempre falharia — e, antes dela, o login já teria sido
    // criado ou a senha trocada. Recusa aqui, antes de qualquer efeito.
    if (["POST", "PATCH", "DELETE"].includes(request.method) && isDevConsoleSyntheticAdminId(adminId)) {
      return json({
        erro: "Alterações na equipe exigem um colaborador Administrativo identificado na auditoria. Use o painel administrativo.",
        codigo: "STAFF_AUDIT_ACTOR_REQUIRED",
      }, 403);
    }

    if (path === "/api/admin/staff" && request.method === "GET") {
      const { data, error } = await db.from("colaboradores").select("id,nome,email,cargo,ativo,permissoes,created_at,updated_at").order("nome");
      if (error) return json({ erro: publicError(error) }, 500);
      return json({ colaboradores: data ?? [] });
    }

    if (path === "/api/admin/staff" && request.method === "POST") {
      const b = await parseBody(request);
      const nome = String(b.nome ?? "").trim();
      const email = String(b.email ?? "").trim().toLowerCase();
      const cargo = cargoValido(b.cargo ?? b.perfil);
      const senhaTemporaria = String(b.senhaTemporaria ?? "");
      const permissoes = permissoesValidas(b.permissoes) ?? [];
      if (!nome || !email || !cargo) return json({ erro: "Nome, e-mail e cargo são obrigatórios." }, 400);
      if (adminCargo !== "administrativo" && (cargo === "administrativo" || cargo === "gestao")) {
        return json({ erro: "Somente o perfil administrativo pode criar acessos elevados." }, 403);
      }
      if (adminCargo !== "administrativo" && permissoes.length > 0) {
        return json({ erro: "Somente o perfil administrativo pode conceder permissões administrativas." }, 403);
      }
      if (senhaTemporaria.length < 12) return json({ erro: "A senha temporária deve ter ao menos 12 caracteres." }, 400);

      const { data: auth, error: authError } = await db.auth.admin.createUser({
        email,
        password: senhaTemporaria,
        email_confirm: true,
        user_metadata: { nome, tipo: "colaborador", cargo },
      });
      if (authError || !auth.user) return json({ erro: publicError(authError, "Não foi possível criar o acesso.") }, 400);

      const { data, error } = await db.rpc("admin_salvar_colaborador_auditado", {
        p_actor_auth_id: adminId, p_id: null,
        p_dados: { auth_user_id: auth.user.id, nome, email, cargo, permissoes, ativo: true },
      });
      if (error) {
        await db.auth.admin.deleteUser(auth.user.id).catch(() => undefined);
        return json({ erro: publicError(error) }, error.code === "42501" ? 403 : 400);
      }
      return json({ colaborador: data }, 201);
    }

    const staffMatch = path.match(/^\/api\/admin\/staff\/([^/]+)$/);
    if (staffMatch && request.method === "PATCH") {
      const id = decodeURIComponent(staffMatch[1]);
      const b = await parseBody(request);
      const { data: atual, error: atualError } = await db.from("colaboradores").select("id,auth_user_id,nome,email,cargo,ativo,permissoes").eq("id", id).maybeSingle();
      if (atualError || !atual) return json({ erro: "Colaborador não encontrado." }, 404);
      if (adminCargo !== "administrativo") {
        if (atual.cargo === "administrativo" || atual.cargo === "gestao") {
          return json({ erro: "Somente o perfil administrativo pode alterar acessos elevados." }, 403);
        }
        if (b.cargo !== undefined || b.perfil !== undefined || b.permissoes !== undefined) {
          return json({ erro: "Somente o perfil administrativo pode alterar cargo ou permissões." }, 403);
        }
      }

      const novoCargo = b.cargo !== undefined || b.perfil !== undefined ? cargoValido(b.cargo ?? b.perfil) : null;
      if ((b.cargo !== undefined || b.perfil !== undefined) && !novoCargo) return json({ erro: "Cargo inválido." }, 400);
      if (b.ativo !== undefined && typeof b.ativo !== "boolean") return json({ erro: "Status inválido." }, 400);
      const novoAtivo = b.ativo !== undefined ? Boolean(b.ativo) : Boolean(atual.ativo);
      if (String(atual.auth_user_id) === adminId && (!novoAtivo || (novoCargo && novoCargo !== "administrativo"))) {
        return json({ erro: "Você não pode remover o próprio acesso administrativo." }, 409);
      }

      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (b.nome !== undefined) {
        const nome = String(b.nome).trim();
        if (!nome) return json({ erro: "Nome inválido." }, 400);
        patch.nome = nome;
      }

      // Dados de acesso (e-mail de login e senha): somente o cargo Administrativo.
      const novoEmail = b.email !== undefined ? String(b.email).trim().toLowerCase() : null;
      const novaSenha = b.senhaTemporaria !== undefined ? String(b.senhaTemporaria) : null;
      if ((novoEmail !== null || novaSenha !== null) && adminCargo !== "administrativo") {
        return json({ erro: "Somente o perfil administrativo pode alterar e-mail ou senha de acesso." }, 403);
      }
      if (novoEmail !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(novoEmail)) return json({ erro: "E-mail inválido." }, 400);
      if (novaSenha !== null && novaSenha.length < 12) return json({ erro: "A senha temporária deve ter ao menos 12 caracteres." }, 400);
      if (novoEmail !== null) patch.email = novoEmail;
      if (novoCargo) patch.cargo = novoCargo;
      if (b.ativo !== undefined) patch.ativo = novoAtivo;
      const permissoes = permissoesValidas(b.permissoes);
      if (permissoes !== null) patch.permissoes = permissoes;

      // 1) Cadastro + auditoria numa transação só. A RPC revalida o ator, os campos
      //    e a autotrava ANTES de qualquer efeito irreversível no login: se ela
      //    recusar, nem e-mail nem senha mudam.
      const { data, error } = await db.rpc("admin_salvar_colaborador_auditado", {
        p_actor_auth_id: adminId, p_id: id, p_dados: patch,
      });
      if (error) return json({ erro: publicError(error) }, error.code === "42501" ? 403 : 400);

      // 2) Login (e-mail e/ou senha) só depois do cadastro auditado.
      if (novoEmail !== null || novaSenha !== null) {
        const { error: authErro } = await db.auth.admin.updateUserById(String(atual.auth_user_id), {
          ...(novoEmail !== null ? { email: novoEmail, email_confirm: true } : {}),
          ...(novaSenha !== null ? { password: novaSenha } : {}),
        });
        if (authErro) {
          // O login não mudou: devolve o cadastro ao estado anterior pela mesma RPC
          // auditada (a trilha fica com a alteração e a reversão), para que a
          // resposta de erro signifique "nada foi alterado".
          const reversao = valoresAnterioresColaborador(atual, patch);
          if (Object.keys(reversao).length > 0) {
            const { error: reversaoErro } = await db.rpc("admin_salvar_colaborador_auditado", {
              p_actor_auth_id: adminId, p_id: id, p_dados: { ...reversao, updated_at: new Date().toISOString() },
            });
            if (reversaoErro) {
              console.error("STAFF_PATCH_REVERSAO_FALHOU: login inalterado, cadastro ficou com a alteração auditada.");
              return json({
                erro: "O acesso não foi atualizado, mas os dados do cadastro foram salvos. Recarregue a equipe e revise o colaborador.",
                codigo: "STAFF_ACESSO_NAO_ATUALIZADO",
              }, 500);
            }
          }
          return json({ erro: publicError(authErro, "Não foi possível atualizar o acesso. Nenhuma alteração foi salva.") }, 400);
        }
        if (novaSenha !== null) {
          const { error: logErro } = await db.from("logs_alteracoes").insert({ usuario: adminColaboradorId, acao: "redefiniu_senha_colaborador", entidade: "colaboradores", entidade_id: id, detalhes: {} });
          if (logErro) console.error("STAFF_LOG_SENHA_FALHOU: senha redefinida; a alteração do cadastro já está auditada pela RPC.");
        }
      }
      return json({ colaborador: data });
    }

    // Excluir perfil: só Administrativo, nunca o próprio, e só sem histórico ligado.
    if (staffMatch && request.method === "DELETE") {
      if (adminCargo !== "administrativo") return json({ erro: "Somente o perfil administrativo pode excluir colaboradores." }, 403);
      const id = decodeURIComponent(staffMatch[1]);
      const { data, error } = await db.rpc("admin_excluir_colaborador_auditado", { p_actor_auth_id: adminId, p_id: id });
      if (error) {
        const msg = String(error.message ?? "");
        if (msg.includes("STAFF_HAS_HISTORY")) {
          let historico: Record<string, number> = {};
          try { historico = JSON.parse(String((error as { details?: string }).details ?? "{}")); } catch { /* sem detalhe */ }
          return json({ erro: "Este perfil tem histórico (vendas, clientes, comissões ou agendamentos) e não pode ser excluído. Desative o acesso para preservar o histórico.", codigo: "STAFF_HAS_HISTORY", historico }, 409);
        }
        if (msg.includes("STAFF_SELF_DELETE")) return json({ erro: "Você não pode excluir o próprio perfil." }, 409);
        if (msg.includes("STAFF_NOT_FOUND")) return json({ erro: "Colaborador não encontrado." }, 404);
        return json({ erro: publicError(error) }, error.code === "42501" ? 403 : 400);
      }
      const authUserId = (data as { auth_user_id?: string } | null)?.auth_user_id;
      if (authUserId) await db.auth.admin.deleteUser(authUserId).catch(() => undefined);
      return json({ excluido: true });
    }

    return null;
  }

  return null;
}
