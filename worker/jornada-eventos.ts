/**
 * Linha do tempo da cliente para o Dev Console (migration_127, tabela eventos_jornada).
 *
 * O Dev Console mostra duas colunas em frases simples:
 *   - Problemas: "Maria tentou entrar e não conseguiu — a data de nascimento não confere (dia e mês invertidos)"
 *                "Maria tentou anexar o comprovante e não conseguiu — arquivo maior que 10 MB"
 *                "Maria teve a agenda cirúrgica liberada antes do processo — o pagamento não estava quitado"
 *   - Deu certo: "Maria entrou no app", "Maria anexou o comprovante da parcela 3/12",
 *                "Maria teve a parcela 3/12 confirmada como paga", "Ana (Admin) confirmou assinatura dos termos"
 *
 * Fontes: eventos_jornada (login e ações da cliente gravados aqui; agenda e parcelas pelos gatilhos
 * do banco), logs_alteracoes (o que a equipe e o sistema alteraram) e monitoramento_erros (erros de
 * tela no navegador). Nada de CPF, data de nascimento, token ou arquivo: só o motivo em texto.
 * Registrar nunca derruba a requisição.
 */
import { createServiceSupabaseClient, type Env } from "./supabase";
import { getCookie, verificarTokenSessao } from "./session";
import { getRequestId, pseudonymizeActorId } from "./logger";
import { podeVerMonitoramento } from "./monitoramento-acessos";

type Json = Record<string, any>;
type Db = ReturnType<typeof createServiceSupabaseClient>;

export type ResultadoEvento = "ok" | "falha" | "alerta";

export type EventoJornada = {
  clienteId?: string | null;
  ator?: "cliente" | "admin" | "sistema";
  area: string;
  acao: string;
  resultado: ResultadoEvento;
  /** Frase sem o sujeito: "anexou o comprovante". */
  descricao: string;
  motivo?: string | null;
  identificacao?: string | null;
  rota?: string | null;
  metodo?: string | null;
  statusHttp?: number | null;
  requestId?: string | null;
  detalhes?: Json;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COOKIE_CLIENTE = "cliente_session";
const DIA_MS = 86_400_000;

const corta = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function registrarEvento(env: Env, e: EventoJornada, deps: { db?: Db } = {}) {
  try {
    const db = deps.db ?? createServiceSupabaseClient(env);
    const { error } = await db.from("eventos_jornada").insert({
      cliente_id: e.clienteId && UUID_RE.test(e.clienteId) ? e.clienteId : null,
      ator: e.ator ?? "cliente",
      area: e.area,
      acao: e.acao,
      resultado: e.resultado,
      descricao: e.descricao.slice(0, 300),
      motivo: corta(e.motivo, 400),
      identificacao: corta(e.identificacao, 40),
      rota: corta(e.rota, 200),
      metodo: corta(e.metodo, 10),
      status_http: e.statusHttp ?? null,
      request_id: corta(e.requestId, 64),
      detalhes: e.detalhes ?? {},
    });
    // Supabase não lança erro em HTTP 4xx/5xx: é retornado em `error`.
    // Não emitir o objeto ou o evento, que podem conter dados privados.
    if (error) console.warn("JORNADA_EVENTO_GRAVACAO_FALHOU");
  } catch {
    // A linha do tempo é diagnóstico e nunca impede a ação da cliente.
    console.warn("JORNADA_EVENTO_GRAVACAO_FALHOU");
  }
}

// ------------------------------------------------------------------ login

/** CPF mascarado para identificar tentativas sem cadastro: "***.***.*89-01". */
export function mascararCpf(cpf: string) {
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? `***.***.*${d.slice(7, 9)}-${d.slice(9)}` : "CPF incompleto";
}

/**
 * Por que a data digitada não bate com a do cadastro, sem expor nenhuma das duas.
 * As duas no formato AAAA-MM-DD.
 */
export function motivoDataNascimento(digitada: string, cadastrada: string | null | undefined) {
  const c = String(cadastrada ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c)) return "O CPF está cadastrado, mas a cliente não tem data de nascimento no cadastro.";
  const [ad, md, dd] = digitada.split("-");
  const [ac, mc, dc] = c.split("-");
  if (ad === ac && dd === mc && md === dc && dd !== md) return "O CPF está certo, mas a data de nascimento foi digitada com o dia e o mês invertidos.";
  const partes = [dd !== dc ? "o dia" : null, md !== mc ? "o mês" : null, ad !== ac ? "o ano" : null].filter(Boolean) as string[];
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0];
  return `O CPF está certo, mas a data de nascimento não confere com o cadastro (${lista} ${partes.length > 1 ? "estão diferentes" : "está diferente"}).`;
}

export type MotivoLogin =
  | { tipo: "ok"; clienteId: string }
  | { tipo: "campos_vazios" }
  | { tipo: "formato"; cpfDigitos: number; dataValida: boolean }
  | { tipo: "muitas_tentativas"; cpf: string }
  | { tipo: "cpf_nao_cadastrado"; cpf: string }
  | { tipo: "data_nao_confere"; clienteId: string; digitada: string; cadastrada: string | null }
  | { tipo: "arquivada"; clienteId: string }
  | { tipo: "acesso_nao_liberado"; clienteId: string }
  | { tipo: "erro_sistema"; motivo: string };

/** Evento do login: quem tentou e exatamente por que não entrou. */
export function eventoDoLogin(m: MotivoLogin): EventoJornada {
  const base = { area: "login", acao: "login", rota: "/api/cliente/auth", metodo: "POST" };
  const falha = (motivo: string, extra: Partial<EventoJornada> = {}): EventoJornada =>
    ({ ...base, resultado: "falha", descricao: "tentou entrar no app e não conseguiu", motivo, ...extra });
  switch (m.tipo) {
    case "ok": return { ...base, clienteId: m.clienteId, resultado: "ok", descricao: "entrou no app", statusHttp: 200 };
    case "campos_vazios": return falha("Não preencheu o CPF ou a data de nascimento.", { statusHttp: 400 });
    case "formato": return falha(m.cpfDigitos !== 11
      ? `O CPF digitado está incompleto (${m.cpfDigitos} de 11 números).`
      : "A data de nascimento foi digitada num formato que o app não reconhece.", { statusHttp: 400 });
    case "muitas_tentativas": return falha("Errou muitas vezes seguidas e o app bloqueou novas tentativas por 15 minutos.", { identificacao: mascararCpf(m.cpf), statusHttp: 429 });
    case "cpf_nao_cadastrado": return falha("Este CPF não está cadastrado no sistema (pode ter sido digitado errado ou a cliente ainda não foi cadastrada).", { identificacao: mascararCpf(m.cpf), statusHttp: 401 });
    case "data_nao_confere": return falha(motivoDataNascimento(m.digitada, m.cadastrada), { clienteId: m.clienteId, statusHttp: 401 });
    case "arquivada": return falha("O cadastro desta cliente está arquivado (excluído).", { clienteId: m.clienteId, statusHttp: 403 });
    case "acesso_nao_liberado": return falha("O acesso ao app ainda não foi liberado pela equipe para esta cliente.", { clienteId: m.clienteId, statusHttp: 403 });
    case "erro_sistema": return falha(`Falha do sistema: ${m.motivo}`, { statusHttp: 503 });
  }
}

// ------------------------------------------------------------------ ações da cliente no app

type Acao = { area: string; acao: string; ok: string; falha: string };

const ACOES: { metodos: string[]; rota: RegExp; a: Acao }[] = [
  { metodos: ["POST"], rota: /^\/api\/cliente\/boletos\/[^/]+\/anexar$/, a: { area: "pagamento", acao: "comprovante_anexado", ok: "anexou o comprovante", falha: "tentou anexar o comprovante e não conseguiu" } },
  { metodos: ["DELETE"], rota: /^\/api\/cliente\/boletos\/[^/]+\/comprovante$/, a: { area: "pagamento", acao: "comprovante_removido", ok: "removeu o comprovante", falha: "tentou remover o comprovante e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/agendar$/, a: { area: "agenda", acao: "agendou", ok: "fez um agendamento", falha: "tentou agendar e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/agendar-cirurgia$/, a: { area: "agenda", acao: "agendou_cirurgia", ok: "escolheu a data da cirurgia", falha: "tentou escolher a data da cirurgia e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/(remarcar-agendamento|agendamento\/reagendar)$/, a: { area: "agenda", acao: "remarcou", ok: "pediu para remarcar o agendamento", falha: "tentou remarcar o agendamento e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/agendamento\/cancelar$/, a: { area: "agenda", acao: "cancelou", ok: "cancelou o agendamento", falha: "tentou cancelar o agendamento e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/solicitacao-liberacao-financeira$/, a: { area: "agenda", acao: "pediu_liberacao_financeira", ok: "pediu a liberação financeira", falha: "tentou pedir a liberação financeira e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/agenda\/solicitar-liberacao$/, a: { area: "agenda", acao: "pediu_liberacao_agenda", ok: "pediu a liberação da agenda", falha: "tentou pedir a liberação da agenda e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/journey\/payment-choice$/, a: { area: "jornada", acao: "escolheu_pagamento", ok: "escolheu a forma de pagamento", falha: "tentou escolher a forma de pagamento e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/journey\/request-terms$/, a: { area: "jornada", acao: "pediu_termos", ok: "pediu os termos para assinar", falha: "tentou pedir os termos e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/journey\/schedule$/, a: { area: "jornada", acao: "agendou_jornada", ok: "agendou pela jornada", falha: "tentou agendar pela jornada e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/credit-ops\/redeem$/, a: { area: "clube", acao: "resgatou_recompensa", ok: "resgatou uma recompensa do Clube", falha: "tentou resgatar uma recompensa do Clube e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/credit-ops\/beneficios\/[^/]+\/(usar|solicitar)$/, a: { area: "clube", acao: "usou_beneficio", ok: "usou um benefício do Clube", falha: "tentou usar um benefício do Clube e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/credit-ops\/referrals$/, a: { area: "clube", acao: "indicou", ok: "indicou uma amiga", falha: "tentou indicar uma amiga e não conseguiu" } },
  { metodos: ["POST", "PUT"], rota: /^\/api\/cliente\/perfil\/foto$/, a: { area: "perfil", acao: "trocou_foto", ok: "trocou a foto do perfil", falha: "tentou trocar a foto do perfil e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/push\/subscribe$/, a: { area: "notificacoes", acao: "ativou_notificacoes", ok: "ativou as notificações", falha: "tentou ativar as notificações e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/push\/unsubscribe$/, a: { area: "notificacoes", acao: "desativou_notificacoes", ok: "desativou as notificações", falha: "tentou desativar as notificações e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/payments\/mercado-pago\/preference$/, a: { area: "pagamento", acao: "abriu_mercado_pago", ok: "abriu o pagamento pelo Mercado Pago", falha: "tentou pagar pelo Mercado Pago e não conseguiu" } },
  { metodos: ["POST"], rota: /^\/api\/cliente\/logout$/, a: { area: "login", acao: "saiu", ok: "saiu do app", falha: "tentou sair do app e não conseguiu" } },
];

/** Leituras que viram evento só quando falham (5xx) ou quando o acesso foi bloqueado (403). */
const TELAS: [RegExp, string][] = [
  [/^\/api\/cliente\/boletos/, "os boletos"],
  [/^\/api\/cliente\/agenda/, "a agenda"],
  [/^\/api\/cliente\/journey/, "a jornada"],
  [/^\/api\/cliente\/notificacoes/, "as notificações"],
  [/^\/api\/cliente\/credit-ops/, "o Clube"],
  [/^\/api\/cliente\/perfil/, "o perfil"],
  [/^\/api\/cliente\/session/, "o app"],
  [/^\/api\/cliente\/home-campanhas/, "a tela inicial"],
  [/^\/api\/cliente\/frase-do-dia/, "a frase do dia"],
  [/^\/api\/cliente\/config/, "as configurações"],
];

/** Ruído técnico que não interessa na linha do tempo. */
const IGNORAR = [/^\/api\/cliente\/auth$/, /^\/api\/cliente\/app-telemetry$/, /^\/api\/cliente\/push\/vapid$/, /^\/api\/cliente\/notificacoes\/(ler-todas|[^/]+\/ler)$/, /^\/api\/cliente\/config-publica$/];

const rotaLegivel = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id");

/** Qual evento uma requisição da cliente gera (null = não registra). Puro, para teste. */
export function eventoDaRequisicao(metodo: string, path: string, status: number): Pick<EventoJornada, "area" | "acao" | "resultado" | "descricao"> | null {
  if (!path.startsWith("/api/cliente/") || IGNORAR.some((r) => r.test(path))) return null;
  const m = metodo.toUpperCase();
  const ok = status < 400;
  if (m === "GET" || m === "HEAD") {
    if (status < 500 && status !== 403) return null;
    const tela = TELAS.find(([r]) => r.test(path))?.[1] ?? "uma tela do app";
    return status === 403
      ? { area: "acesso", acao: "acesso_bloqueado", resultado: "falha", descricao: `tentou abrir ${tela}, mas o acesso está bloqueado` }
      : { area: "sistema", acao: "tela_falhou", resultado: "falha", descricao: `tentou abrir ${tela} e o sistema falhou` };
  }
  // Sessão vencida não é ação: o app manda para o login, que gera o próprio evento.
  if (status === 401) return null;
  const a = ACOES.find((x) => x.metodos.includes(m) && x.rota.test(path))?.a
    ?? { area: "app", acao: "acao_app", ok: `usou uma função do app (${rotaLegivel(path)})`, falha: `tentou usar uma função do app (${rotaLegivel(path)}) e não conseguiu` };
  return { area: a.area, acao: a.acao, resultado: ok ? "ok" : "falha", descricao: ok ? a.ok : a.falha };
}

async function motivoDaResposta(response: Response) {
  try {
    const corpo = await response.clone().json() as Json;
    const texto = corta(corpo?.erro, 300) ?? corta(corpo?.message, 300) ?? corta(corpo?.error, 300);
    if (texto && texto !== "ROTA_NAO_ENCONTRADA") return texto;
  } catch { /* corpo não é JSON */ }
  return response.status >= 500 ? `Falha interna do sistema (HTTP ${response.status}).` : `O sistema recusou a ação (HTTP ${response.status}).`;
}

/**
 * Registra a ação da cliente depois da resposta. Chamado em todas as requisições /api/cliente/*;
 * ignora leituras que deram certo e o ruído técnico.
 */
export async function registrarAcaoCliente(request: Request, response: Response, env: Env, deps: { db?: Db; requestId?: string } = {}) {
  try {
    const url = new URL(request.url);
    const evento = eventoDaRequisicao(request.method, url.pathname, response.status);
    if (!evento || !env.CLIENTE_SESSION_SECRET) return;
    // Só grava para a cliente logada e vinda do próprio app: requisição de outro site ou sem
    // sessão nunca escreve no banco (não vira porta para encher a tabela).
    const origem = request.headers.get("Origin");
    if (origem && origem !== url.origin) return;
    const sessao = await verificarTokenSessao(getCookie(request, COOKIE_CLIENTE), env.CLIENTE_SESSION_SECRET).catch(() => null);
    if (!sessao?.clienteId) return;
    const db = deps.db ?? createServiceSupabaseClient(env);
    let descricao = evento.descricao;
    const detalhes: Json = {};
    const boleto = url.pathname.match(/^\/api\/cliente\/boletos\/([^/]+)\/(anexar|comprovante)$/);
    if (boleto && UUID_RE.test(decodeURIComponent(boleto[1]))) {
      detalhes.boleto_id = decodeURIComponent(boleto[1]);
      const { data } = await db.from("boletos_todos").select("numero_parcela,total_parcelas").eq("id", detalhes.boleto_id).maybeSingle();
      const p = data as Json | null;
      if (p?.numero_parcela) descricao = descricao.replace("o comprovante", `o comprovante da parcela ${p.numero_parcela}/${p.total_parcelas ?? "?"}`);
    }
    await registrarEvento(env, {
      ...evento,
      descricao,
      clienteId: sessao?.clienteId ?? null,
      ator: "cliente",
      motivo: evento.resultado === "ok" ? null : await motivoDaResposta(response),
      rota: rotaLegivel(url.pathname),
      metodo: request.method.toUpperCase(),
      statusHttp: response.status,
      requestId: deps.requestId ?? getRequestId(request),
      detalhes,
    }, { db });
  } catch {
    // diagnóstico nunca derruba a requisição
  }
}

// ------------------------------------------------------------------ leitura para o Dev Console

const ACOES_EQUIPE: Record<string, string> = {
  liberou_agenda_cirurgica: "liberou a agenda cirúrgica",
  confirmou_assinatura_termos: "confirmou a assinatura dos termos",
  agendou_cirurgia: "agendou a cirurgia",
  editou_cliente: "editou o cadastro da cliente",
  editou_parcela: "editou uma parcela",
  excluiu_parcela: "excluiu uma parcela",
  criou_carne: "criou um carnê",
  editou_carne: "editou um carnê",
  excluiu_carne: "excluiu um carnê",
  enviou_notificacao_manual: "enviou uma notificação manual",
  cadastrou_cliente_a_partir_de_venda: "cadastrou uma cliente a partir de uma venda",
  anexou_comprovante_baixa_manual: "deu baixa manual com comprovante",
  alterou_regras_operacionais: "alterou as regras operacionais",
  definiu_mensagem_do_dia: "definiu a mensagem do dia",
  falhou_ativacao_integracao: "tentou ativar uma integração e não conseguiu",
};

export function fraseAcaoEquipe(acao: string) {
  return ACOES_EQUIPE[acao] ?? acao.replace(/_/g, " ");
}

const primeiroNome = (nome: unknown) => {
  const n = corta(nome, 120);
  if (!n) return null;
  const partes = n.split(/\s+/);
  return partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : partes[0];
};

export type ItemAtividade = {
  id: string;
  quando: string;
  resultado: ResultadoEvento;
  area: string;
  origem: "app" | "equipe" | "sistema" | "tela";
  quem: { tipo: string; nome: string | null; clienteId: string | null };
  frase: string;
  motivo: string | null;
  tecnico: { acao: string; rota: string | null; metodo: string | null; status: number | null; requestId: string | null };
};

/** GET /api/admin/monitoramento-jornada?dias=1&cliente=<uuid> */
export async function jornadaApi(request: Request, env: Env, deps: { db?: Db; autorizado?: boolean } = {}): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/admin/monitoramento-jornada" || request.method !== "GET") return null;
  const resposta = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  if (!(deps.autorizado ?? await podeVerMonitoramento(request, env))) return resposta({ erro: "Sem permissão para visualizar o monitoramento." }, 403);
  const dias = Math.min(Math.max(Number(url.searchParams.get("dias") || 1), 1), 30);
  const clienteFiltro = url.searchParams.get("cliente");
  if (clienteFiltro && !UUID_RE.test(clienteFiltro)) return resposta({ erro: "Cliente inválida." }, 400);
  const desde = new Date(Date.now() - dias * DIA_MS).toISOString();
  const db = deps.db ?? createServiceSupabaseClient(env);

  let qEventos = db.from("eventos_jornada").select("id,criado_em,cliente_id,ator,area,acao,resultado,descricao,motivo,identificacao,rota,metodo,status_http,request_id").gte("criado_em", desde);
  if (clienteFiltro) qEventos = qEventos.eq("cliente_id", clienteFiltro);
  let qLogs = db.from("logs_alteracoes").select("id,created_at,usuario,acao,entidade,entidade_id").gte("created_at", desde);
  if (clienteFiltro) qLogs = qLogs.eq("entidade_id", clienteFiltro);
  const [eventos, logs, colaboradores, erros] = await Promise.all([
    qEventos.order("criado_em", { ascending: false }).limit(600),
    qLogs.order("created_at", { ascending: false }).limit(300),
    db.from("colaboradores").select("id,auth_user_id,nome"),
    clienteFiltro
      ? Promise.resolve({ data: [] as Json[], error: null })
      : db.from("monitoramento_erros").select("id,criado_em,actor_type,actor_id,nivel,codigo,mensagem,rota,request_id").eq("origem", "frontend").in("nivel", ["error", "fatal"]).gte("criado_em", desde).order("criado_em", { ascending: false }).limit(150),
  ]);
  if (eventos.error) {
    return resposta({ erro: "A linha do tempo ainda não está disponível neste banco (migration_127 pendente).", codigo: "MIGRATION_127_PENDENTE" }, 503);
  }
  const listaEventos = (eventos.data ?? []) as Json[];
  const listaLogs = logs.error ? [] : (logs.data ?? []) as Json[];
  const listaErros = erros.error ? [] : (erros.data ?? []) as Json[];

  const idsClientes = [...new Set(listaEventos.map((e) => e.cliente_id).filter(Boolean))] as string[];
  const nomes = new Map<string, string>();
  if (idsClientes.length) {
    const { data } = await db.from("clientes").select("id,nome_completo").in("id", idsClientes);
    for (const c of (data ?? []) as Json[]) nomes.set(String(c.id), primeiroNome(c.nome_completo) ?? "Cliente");
  }
  const nomeColaborador = new Map<string, string>();
  for (const c of (colaboradores.data ?? []) as Json[]) {
    const n = primeiroNome(c.nome) ?? "Equipe";
    for (const k of [c.id, c.auth_user_id, c.auth_user_id ? `admin:${c.auth_user_id}` : null]) if (k) nomeColaborador.set(String(k), n);
  }

  const itens: ItemAtividade[] = [];
  for (const e of listaEventos) {
    const nome = e.cliente_id ? nomes.get(String(e.cliente_id)) ?? "Cliente removida" : null;
    const sujeito = nome ?? (e.identificacao ? `Alguém com o CPF ${e.identificacao}` : e.ator === "sistema" ? "O sistema" : "Uma cliente");
    itens.push({
      id: `ev:${e.id}`, quando: e.criado_em, resultado: e.resultado, area: e.area,
      origem: e.ator === "sistema" ? "sistema" : "app",
      quem: { tipo: e.ator, nome, clienteId: e.cliente_id ?? null },
      frase: `${sujeito} ${e.descricao}`, motivo: e.motivo ?? null,
      tecnico: { acao: e.acao, rota: e.rota ?? null, metodo: e.metodo ?? null, status: e.status_http ?? null, requestId: e.request_id ?? null },
    });
  }
  for (const l of listaLogs) {
    const usuario = String(l.usuario ?? "");
    const sistema = !usuario || usuario.startsWith("sistema");
    // A liberação automática já aparece pelo gatilho do banco (com a checagem de alerta).
    if (sistema && l.acao === "liberou_agenda_cirurgica") continue;
    const quem = sistema ? "O sistema" : `${nomeColaborador.get(usuario) ?? "Alguém da equipe"} (equipe)`;
    const acao = String(l.acao ?? "");
    itens.push({
      id: `log:${l.id ?? l.created_at}`, quando: l.created_at,
      resultado: /falhou|erro|rejeit/.test(acao) ? "falha" : "ok",
      area: String(l.entidade ?? "admin"), origem: sistema ? "sistema" : "equipe",
      quem: { tipo: sistema ? "sistema" : "admin", nome: sistema ? null : nomeColaborador.get(usuario) ?? null, clienteId: null },
      frase: `${quem} ${fraseAcaoEquipe(acao)}`, motivo: null,
      tecnico: { acao, rota: null, metodo: null, status: null, requestId: null },
    });
  }
  if (listaErros.some((e) => e.actor_type === "cliente")) {
    // O monitoramento guarda a cliente pseudonimizada: recalcula o pseudônimo das clientes ativas.
    const { data } = await db.from("clientes").select("id,nome_completo").eq("ativo", true).limit(2000);
    for (const c of (data ?? []) as Json[]) {
      const p = await pseudonymizeActorId(String(c.id), env);
      if (p) nomes.set(`ps:${p}`, primeiroNome(c.nome_completo) ?? "Cliente");
    }
  }
  for (const e of listaErros) {
    const nome = e.actor_type === "cliente" ? nomes.get(`ps:${e.actor_id}`) ?? null : null;
    const sujeito = nome ?? (e.actor_type === "admin" ? "Alguém da equipe" : "Uma cliente");
    itens.push({
      id: `err:${e.id}`, quando: e.criado_em, resultado: "falha", area: "tela", origem: "tela",
      quem: { tipo: e.actor_type ?? "cliente", nome, clienteId: null },
      frase: `${sujeito} viu um erro na tela ${e.rota ?? ""}`.trim(),
      motivo: corta(e.mensagem, 300),
      tecnico: { acao: e.codigo ?? "erro_tela", rota: e.rota ?? null, metodo: null, status: null, requestId: e.request_id ?? null },
    });
  }
  itens.sort((a, b) => String(b.quando).localeCompare(String(a.quando)));

  const problemas = itens.filter((i) => i.resultado !== "ok");
  const sucessos = itens.filter((i) => i.resultado === "ok");
  // "3 clientes erraram a data de nascimento": os motivos que mais se repetem.
  const porMotivo = new Map<string, { motivo: string; acao: string; total: number; ultimo: string }>();
  for (const p of problemas) {
    const chave = `${p.tecnico.acao}|${p.motivo ?? p.frase}`;
    const atual = porMotivo.get(chave);
    if (atual) atual.total++;
    else porMotivo.set(chave, { motivo: p.motivo ?? p.frase, acao: p.tecnico.acao, total: 1, ultimo: p.quando });
  }
  return resposta({
    geradoEm: new Date().toISOString(),
    dias,
    resumo: {
      deuCerto: sucessos.length,
      falhas: problemas.filter((p) => p.resultado === "falha").length,
      alertas: problemas.filter((p) => p.resultado === "alerta").length,
      clientesComProblema: new Set(problemas.map((p) => p.quem.clienteId).filter(Boolean)).size,
    },
    motivosFrequentes: [...porMotivo.values()].filter((m) => m.total > 1).sort((a, b) => b.total - a.total).slice(0, 6),
    problemas: problemas.slice(0, 300),
    sucessos: sucessos.slice(0, 300),
  });
}
