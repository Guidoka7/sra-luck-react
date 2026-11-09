import { publicError } from "./http-security";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { buscarColaboradorAdminAtivo, PERMISSOES_ADMIN, temPermissaoAdmin } from "./admin-auth";
import { getCookie, verificarTokenAdmin } from "./session";
import { type WebPushResultado } from "./web-push-sender";
import { enviarPushParaClienteTodosCanais } from "./push-multicanal";
import { statusCanaisPush } from "./push-settings";
import { adicionarDiasCivil, hojeSaoPaulo, intervaloDiaOperacionalUtc } from "../src/lib/dataCivil";
import { DEV_CONSOLE_SYNTHETIC_COLABORADOR_ID } from "./dev-console-auth";
import { recusaRotinaAgendada, segredosIguais } from "./cron-auth";
import { DIA_RECORRENTE, TEMPLATES_PADRAO, VARIAVEIS_TEMPLATE } from "./notificacao-templates-padrao";
import { EVENTOS_PADRAO, NOMES_CATEGORIA } from "./notificacao-eventos-padrao";
import { despacharPushPendentes } from "./notificacoes-despacho";
import { exigirLeituraCompleta, lerTodasAsLinhas } from "./supabase-paginacao";
import {
  aprovarLote, cancelarLote, carregarConfigCentral, conversarSobreLote, detalharLote, editarItem, explicarLote, gerarMensagens,
  listarLotes, prepararLote, reprocessarFalhas, rotinaFinanceira, SEGMENTOS, validarAlteracaoConfig, type Contexto,
} from "./notificacoes-lotes";

/**
 * "Enviar agora" (envio imediato, forcar=true) pula o intervalo da régua, mas nunca repete a cobrança:
 * a cliente cujas parcelas em atraso já foram todas cobradas nas últimas envio_imediato_cooldown_horas
 * (notificacoes_config; padrão 12 h, de 1 a 168) fica de fora. SL-11, auditoria de 06/11/2026.
 */
export const COOLDOWN_ENVIO_IMEDIATO_PADRAO_HORAS = 12;
/** Um envio em massa por vez: outro "Enviar agora" só depois deste intervalo (trava com expiração no banco). */
export const INTERVALO_MINIMO_ENVIO_MASSA_MIN = 10;
const TRAVA_ENVIO_MASSA = "notificacoes_envio_imediato";
/** Até quantas parcelas a chave de deduplicação lista por extenso (acima disso, guarda só o hash). */
const LIMITE_PARCELAS_NA_CHAVE = 40;

const DEFAULT_CONFIG = { atraso_habilitado: true, parcela_habilitada: true, frequencia_atraso_horas: 24, max_tentativas: 3, atraso_recorrente_intervalo_dias: 1, envio_imediato_cooldown_horas: COOLDOWN_ENVIO_IMEDIATO_PADRAO_HORAS };

type Db = ReturnType<typeof createServiceSupabaseClient>;
type AcaoAutomacao = "verificar_atrasos" | "verificar_momentos_especiais" | "enviar_agora_todas" | "central_rotina";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function parse(request: Request) {
  try { return await request.json() as Record<string, any>; } catch { return {}; }
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try { return origin === new URL(request.url).origin; } catch { return false; }
}

function cronAuthorized(request: Request, env: Env) {
  const configured = env.NOTIFICACOES_CRON_SECRET?.trim();
  const provided = request.headers.get("x-notificacoes-cron-secret")?.trim();
  return Boolean(configured && provided && segredosIguais(configured, provided));
}

async function adminId(request: Request, env: Env) {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  const session = await verificarTokenAdmin(getCookie(request, "admin_session"), env.CLIENTE_SESSION_SECRET);
  return session?.adminId ?? null;
}

function renderTemplate(text: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((result, [key, value]) => result.replaceAll(`{{${key}}}`, String(value)), text);
}

function formatarData(dataISO: string) {
  const [ano, mes, dia] = String(dataISO).split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : dataISO;
}

function formatarMoeda(valor: unknown) {
  const numero = Number(valor ?? 0);
  return numero.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function diferencaDias(dataISO: string, hojeISO: string) {
  const [y, m, d] = dataISO.split("-").map(Number);
  const [hy, hm, hd] = hojeISO.split("-").map(Number);
  if (![y, m, d, hy, hm, hd].every(Number.isFinite)) return null;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86_400_000);
}

function clienteDoBoleto(boleto: any) {
  return Array.isArray(boleto?.clientes) ? boleto.clientes[0] : boleto?.clientes;
}

export function boletoPodeReceberCobrancaAutomatica(boleto: any) {
  const cliente = clienteDoBoleto(boleto);
  const statusContrato = String(cliente?.status_contrato ?? "ativo");
  return Boolean(
    boleto?.cliente_id
    && boleto?.status === "nao_pago"
    && boleto?.suspensa !== true
    && cliente
    && cliente.ativo !== false
    && !["cancelado", "suspenso"].includes(statusContrato)
  );
}

export function agruparBoletosNotificaveis(boletos: any[]) {
  const grupos = new Map<string, any[]>();
  for (const boleto of boletos.filter(boletoPodeReceberCobrancaAutomatica)) {
    const atual = grupos.get(String(boleto.cliente_id)) ?? [];
    atual.push(boleto);
    grupos.set(String(boleto.cliente_id), atual);
  }
  return [...grupos.entries()].map(([clienteId, itens]) => ({
    clienteId,
    cliente: clienteDoBoleto(itens[0]),
    boletos: itens.sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento))),
  }));
}

/**
 * Régua de atraso: de 1 a 30 dias vale o texto do dia exato (dia sem texto
 * ativo = sem envio naquele dia); de 31 em diante vale o texto único 31+.
 */
export function escolherTemplateAtraso<T extends { dias_referencia: number | null }>(templates: T[], diasAtraso: number): T | null {
  if (diasAtraso < 1) return null;
  const alvo = diasAtraso >= DIA_RECORRENTE ? DIA_RECORRENTE : diasAtraso;
  return templates.find((t) => Number(t.dias_referencia) === alvo) ?? null;
}

export function primeiroNomeCliente(nomeCompleto: unknown) {
  const nome = String(nomeCompleto ?? "").trim().split(/\s+/)[0] ?? "";
  return nome ? nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase() : "cliente";
}

type TemplateTexto = { titulo: string; corpo: string; titulo_multiplas?: string | null; corpo_multiplas?: string | null };

/** Uma notificação por cliente: versão "múltiplas" quando a mensagem cobre 2+ parcelas. */
export function montarMensagemUnificada(template: TemplateTexto, itens: any[], hoje: string, nomeCompleto: unknown) {
  const principal = itens[0];
  const diff = diferencaDias(String(principal.data_vencimento), hoje);
  const vars = {
    nome: primeiroNomeCliente(nomeCompleto),
    cliente: String(nomeCompleto ?? "cliente"),
    parcela: principal.numero_parcela ?? "—",
    total: principal.total_parcelas ?? "—",
    vencimento: formatarData(String(principal.data_vencimento)),
    valor: formatarMoeda(principal.valor),
    dias_atraso: diff == null ? 0 : Math.max(0, -diff),
    quantidade: itens.length,
    valor_total: formatarMoeda(itens.reduce((soma, b) => soma + Number(b.valor ?? 0), 0)),
  };
  const multiplas = itens.length > 1;
  const titulo = multiplas && template.titulo_multiplas?.trim() ? template.titulo_multiplas : template.titulo;
  const corpo = multiplas && template.corpo_multiplas?.trim() ? template.corpo_multiplas : template.corpo;
  return { titulo: renderTemplate(String(titulo), vars), mensagem: renderTemplate(String(corpo), vars) };
}

const VARIAVEIS_VALIDAS = new Set(VARIAVEIS_TEMPLATE.map((v) => v.chave));

/** Recusa texto vazio, longo demais ou com variável que o envio não conhece. */
export function validarTextoTemplate(campo: string, texto: unknown, limite: number, obrigatorio: boolean, permitidas: ReadonlySet<string> = VARIAVEIS_VALIDAS) {
  const valor = String(texto ?? "").trim();
  if (!valor) return obrigatorio ? `${campo} é obrigatório.` : null;
  if (valor.length > limite) return `${campo} deve ter até ${limite} caracteres.`;
  const desconhecidas = [...valor.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1]).filter((v) => !permitidas.has(v));
  if (desconhecidas.length) return `${campo}: variável {{${desconhecidas[0]}}} não existe${permitidas === VARIAVEIS_VALIDAS ? "" : " neste aviso"}.`;
  return null;
}

function listarParcelas(itens: any[], hoje: string, atraso: boolean) {
  const exibidas = itens.slice(0, 4).map((b) => {
    const numero = `${b.numero_parcela ?? "—"}/${b.total_parcelas ?? "—"}`;
    const data = formatarData(String(b.data_vencimento));
    if (!atraso) return `${numero} · ${data}`;
    const diff = diferencaDias(String(b.data_vencimento), hoje);
    const dias = diff == null ? 0 : Math.max(0, -diff);
    return `${numero} · ${dias}d`;
  });
  if (itens.length > 4) exibidas.push(`+ ${itens.length - 4} outra(s)`);
  return exibidas.join(", ");
}

export function classificarStatusPush(push: WebPushResultado) {
  if (!push.configurado) return "nao_configurado";
  if (push.enviadas > 0 && push.falhas > 0) return "parcial";
  if (push.enviadas > 0) return "enviada";
  if (push.falhas > 0) return "falhou";
  return "sem_dispositivo";
}

function acumularPush(total: WebPushResultado, atual: WebPushResultado) {
  total.configurado = total.configurado || atual.configurado;
  total.assinaturas += atual.assinaturas;
  total.enviadas += atual.enviadas;
  total.falhas += atual.falhas;
  total.removidas += atual.removidas;
  total.erros.push(...atual.erros.slice(0, Math.max(0, 20 - total.erros.length)));
}

function novoResumoPush(): WebPushResultado {
  return { configurado: false, assinaturas: 0, enviadas: 0, falhas: 0, removidas: 0, erros: [] };
}

/** Horas entre 1 e 168; valor ausente ou inválido vira o padrão. */
export function limitarHoras(valor: unknown, padrao: number) {
  if (valor === undefined || valor === null || valor === "") return padrao;
  const horas = Math.round(Number(valor));
  return Number.isFinite(horas) ? Math.min(168, Math.max(1, horas)) : padrao;
}

/** Só as chaves da automação direta (o resto de notificacoes_config é da Central de lotes). */
function configAutomacao(config: Record<string, unknown>) {
  return Object.fromEntries(Object.keys(DEFAULT_CONFIG).map((chave) => [chave, config[chave] ?? null]));
}

async function sha256Hex(texto: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Chave determinística do aviso de cobrança, gravada em notificacoes_cliente.chave_dedupe com
 * evento = tipo. O índice único da migration_093 (cliente + evento + chave) faz o banco recusar o
 * segundo aviso igual quando duas rodadas correm juntas (pg_cron, clique, retentativa).
 * Formato: cobranca:<tipo>:<janela>:<ids das parcelas em ordem> (hash acima de 40 parcelas).
 */
export async function chaveDedupeCobranca(tipo: string, janela: string, boletoIds: string[]) {
  const ids = [...new Set(boletoIds.map(String))].sort();
  const lista = ids.length <= LIMITE_PARCELAS_NA_CHAVE ? ids.join(",") : `sha256:${await sha256Hex(ids.join(","))}`;
  return `cobranca:${tipo}:${janela}:${lista}`;
}

/** Parcelas cobertas por um aviso, lidas da chave; null = não se sabe (aviso antigo, de lote ou resumido em hash). */
export function parcelasDaChave(chave: string | null | undefined): string[] | null {
  const m = /^cobranca:[a-z_]+:[^:]+:(.+)$/.exec(chave ?? "");
  if (!m || m[1].startsWith("sha256:")) return null;
  return m[1].split(",").filter(Boolean);
}

/**
 * Envio imediato: a cliente fica de fora quando todas as parcelas de agora já foram cobradas no
 * intervalo. Aviso sem lista de parcelas conta como cobrança de todas (na dúvida, não repete).
 */
export function jaCobradaNoIntervalo(boletoIds: string[], recentes: (string[] | null)[]) {
  if (!recentes.length) return false;
  if (recentes.some((r) => r === null)) return true;
  const cobertas = new Set(recentes.flat());
  return boletoIds.every((id) => cobertas.has(String(id)));
}

/** Parcelas cobradas por avisos do tipo desde a data (uma lista por aviso; null quando não se sabe). */
async function parcelasCobradasDesde(db: Db, clienteId: string, tipo: string, desde: string): Promise<(string[] | null)[]> {
  const { data: logs, error } = await db.from("notificacao_logs").select("notificacao_id")
    .eq("cliente_id", clienteId).eq("tipo", tipo).gte("created_at", desde).limit(50);
  if (error) throw new Error(error.message);
  if (!logs?.length) return [];
  const ids = [...new Set(logs.map((l: any) => l.notificacao_id).filter(Boolean).map(String))];
  const chaves = new Map<string, string | null>();
  if (ids.length) {
    const { data: avisos, error: avisosError } = await db.from("notificacoes_cliente").select("id,chave_dedupe").in("id", ids);
    // Sem a coluna (migration_093 ausente), a cobertura fica desconhecida: na dúvida, não repete.
    if (!avisosError) for (const aviso of avisos ?? []) chaves.set(String((aviso as any).id), (aviso as any).chave_dedupe ?? null);
  }
  return logs.map((l: any) => parcelasDaChave(chaves.get(String(l.notificacao_id)) ?? null));
}

/** O banco recusou o aviso pela chave de deduplicação: outra rodada já registrou o mesmo aviso. */
export class AvisoJaRegistrado extends Error {
  constructor() { super("aviso_ja_registrado"); this.name = "AvisoJaRegistrado"; }
}

function colunaAusente(error: { code?: string } | null) {
  return error?.code === "PGRST204" || error?.code === "42703";
}

/**
 * Trava do envio em massa (integracao_tentar_trava, migration_091): atômica no banco e com
 * expiração. Quem não consegue a trava recebe 409 com há quantos minutos foi o último envio.
 */
async function reservarEnvioEmMassa(db: Db): Promise<{ ok: true } | { ok: false; status: 409 | 503; erro: string; minutosDesdeUltimo: number | null }> {
  const segundos = INTERVALO_MINIMO_ENVIO_MASSA_MIN * 60;
  const { data, error } = await db.rpc("integracao_tentar_trava", { p_nome: TRAVA_ENVIO_MASSA, p_segundos: segundos });
  if (error) return { ok: false, status: 503, erro: "Não foi possível reservar o envio em massa agora. Nada foi enviado; tente de novo em instantes.", minutosDesdeUltimo: null };
  if (data === true) return { ok: true };
  const { data: trava } = await db.from("integracao_travas").select("ate").eq("nome", TRAVA_ENVIO_MASSA).maybeSingle();
  const ate = Date.parse(String((trava as any)?.ate ?? ""));
  const minutos = Number.isFinite(ate) ? Math.max(0, Math.floor((Date.now() - (ate - segundos * 1000)) / 60_000)) : null;
  const ha = minutos == null ? `menos de ${INTERVALO_MINIMO_ENVIO_MASSA_MIN} min` : minutos < 1 ? "menos de 1 min" : `${minutos} min`;
  const espera = minutos == null ? "" : ` Aguarde ${Math.max(1, INTERVALO_MINIMO_ENVIO_MASSA_MIN - minutos)} min para enviar de novo.`;
  return { ok: false, status: 409, erro: `Envio em massa já executado há ${ha}.${espera}`, minutosDesdeUltimo: minutos };
}

async function carregarConfig(db: Db) {
  const { data } = await db.from("notificacoes_config").select("chave,valor,tipo");
  const config: Record<string, any> = { ...DEFAULT_CONFIG };
  for (const item of data ?? []) {
    if (item.tipo === "boolean") config[item.chave] = item.valor === "true";
    else if (item.tipo === "number") config[item.chave] = Number(item.valor);
    else config[item.chave] = item.valor;
  }
  return config as typeof DEFAULT_CONFIG;
}

export async function registrarNotificacao(env: Env, db: Db, input: {
  clienteId: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  emoji?: string;
  destino?: string;
  referenciaId?: string | null;
  url?: string;
  tag?: string;
  action?: string | null;
  /** Chave de deduplicação (chaveDedupeCobranca): o banco recusa o segundo aviso igual. */
  chaveDedupe?: string;
}) {
  const linha = {
    cliente_id: input.clienteId,
    tipo: input.tipo,
    titulo: input.titulo,
    mensagem: input.mensagem,
    emoji: input.emoji ?? "🔔",
    destino: input.destino ?? "agenda",
    referencia_id: input.referenciaId ?? null,
  };
  const inserir = (dados: Record<string, unknown>) => db.from("notificacoes_cliente").insert(dados)
    .select("id,cliente_id,tipo,titulo,mensagem,emoji,destino,referencia_id,created_at").single();
  let { data: notificacao, error } = await inserir(input.chaveDedupe ? { ...linha, evento: input.tipo, chave_dedupe: input.chaveDedupe } : linha);
  if (input.chaveDedupe && error?.code === "23505") throw new AvisoJaRegistrado();
  // Ambiente sem a migration_093 (sem evento/chave_dedupe): grava sem a chave; o intervalo continua valendo.
  if (input.chaveDedupe && colunaAusente(error)) ({ data: notificacao, error } = await inserir(linha));
  if (error || !notificacao) throw new Error(error?.message || "Falha ao registrar notificação.");

  const { error: logError } = await db.from("notificacao_logs").insert({
    cliente_id: input.clienteId,
    notificacao_id: notificacao.id,
    referencia_id: input.referenciaId ?? null,
    tipo: input.tipo,
    titulo: input.titulo,
    corpo: input.mensagem,
    status: "enviada",
    push_enviadas: 0,
    push_falhas: 0,
    // Este caminho entrega o push logo abaixo; "enviando" impede que o
    // despacho de pendentes (notificacoes-despacho.ts) mande de novo.
    push_status: "enviando",
  });
  if (logError) console.error("Falha ao registrar log da notificação:", logError.message);

  try {
    await db.channel(`notificacoes-cliente:${input.clienteId}`).send({
      type: "broadcast",
      event: "nova_notificacao",
      payload: notificacao,
    });
  } catch (error) {
    console.warn("Realtime da notificação indisponível:", error);
  }

  let push: WebPushResultado;
  try {
    push = await enviarPushParaClienteTodosCanais(env, db, input.clienteId, {
      title: input.titulo,
      body: input.mensagem,
      url: input.url ?? "/agenda",
      tag: input.tag ?? `notificacao-${notificacao.id}`,
      notificationId: notificacao.id,
      installmentId: input.referenciaId ?? null,
      tipo: input.tipo,
      action: input.action ?? null,
      destino: input.destino ?? "agenda",
    });
  } catch (error) {
    push = {
      configurado: true,
      assinaturas: 0,
      enviadas: 0,
      falhas: 1,
      removidas: 0,
      erros: [publicError(error, "Falha ao enviar Web Push.")],
    };
  }

  const pushStatus = classificarStatusPush(push);
  const erroPush = push.erros.length ? push.erros.join(" | ").slice(0, 1000) : null;
  const { error: updateLogError } = await db.from("notificacao_logs").update({
    push_enviadas: push.enviadas,
    push_falhas: push.falhas,
    push_status: pushStatus,
    erro_mensagem: erroPush,
  }).eq("notificacao_id", notificacao.id);
  if (updateLogError) console.error("Falha ao atualizar resultado do Web Push:", updateLogError.message);

  return { notificacao, push, pushStatus };
}

async function executarVencimentos(env: Env, db: Db) {
  // Chave "Enviar notificações de parcela a vencer" desligada: nada é enviado.
  if (!(await carregarConfig(db)).parcela_habilitada) {
    return { executado: true, habilitado: false, enviadas: 0, mensagem: "Os lembretes de parcela a vencer estão desligados; nenhum aviso foi enviado." };
  }
  const hoje = hojeSaoPaulo();
  const limite = adicionarDiasCivil(hoje, 2);
  const { inicio: inicioHoje, fimExclusivo: fimHoje } = intervaloDiaOperacionalUtc(hoje);
  // Paginado (SL-08): o PostgREST corta em 1.000 linhas e clientes ficariam sem aviso em silêncio.
  const [{ data: templates, error: templatesError }, leituraBoletos] = await Promise.all([
    db.from("notificacao_templates")
      .select("id,dias_referencia,titulo,corpo,titulo_multiplas,corpo_multiplas,emoji,updated_at")
      .eq("tipo", "parcela_vencer").eq("is_active", true)
      .order("dias_referencia", { ascending: true }).order("updated_at", { ascending: false }),
    lerTodasAsLinhas<any>(() => db.from("boletos")
      .select("id,cliente_id,numero_parcela,total_parcelas,valor,status,suspensa,data_vencimento,clientes(nome_completo,status_contrato,ativo)")
      .gte("data_vencimento", hoje).lte("data_vencimento", limite).eq("status", "nao_pago")
      .order("data_vencimento", { ascending: true })),
  ]);
  if (templatesError) throw new Error(templatesError.message);
  const boletos = exigirLeituraCompleta(leituraBoletos, "Parcelas a vencer");

  // Unificação: quem já tem parcela vencida recebe só o aviso de atraso (que é um só).
  const config = await carregarConfig(db);
  const comAtraso = new Set<string>();
  if (config.atraso_habilitado) {
    const vencidas = exigirLeituraCompleta(await lerTodasAsLinhas<any>(() => db.from("boletos").select("id,cliente_id").lt("data_vencimento", hoje).eq("status", "nao_pago")), "Parcelas vencidas");
    for (const v of vencidas) comAtraso.add(String((v as any).cliente_id));
  }

  let enviadas = 0, ignoradas = 0, falhas = 0, parcelasIncluidas = 0, unificadasNoAtraso = 0;
  const porDiasParaVencer: Record<string, number> = {};
  const push = novoResumoPush();

  for (const grupo of agruparBoletosNotificaveis((boletos ?? []) as any[])) {
    if (comAtraso.has(grupo.clienteId)) { unificadasNoAtraso++; continue; }
    const principal = grupo.boletos[0];
    const diasParaVencer = diferencaDias(String(principal.data_vencimento), hoje);
    if (diasParaVencer == null) continue;
    const template = (templates ?? []).find((t: any) => Number(t.dias_referencia) === diasParaVencer);
    if (!template) continue;

    const { data: recent, error: recentError } = await db.from("notificacao_logs").select("id")
      .eq("cliente_id", grupo.clienteId).eq("tipo", "parcela_vencer")
      .gte("created_at", inicioHoje).lt("created_at", fimHoje).limit(1);
    if (recentError) throw new Error(recentError.message);
    if (recent?.length) { ignoradas++; continue; }

    const { titulo, mensagem } = montarMensagemUnificada(template, grupo.boletos, hoje, grupo.cliente?.nome_completo);
    try {
      const unica = grupo.boletos.length === 1;
      const resultado = await registrarNotificacao(env, db, {
        chaveDedupe: await chaveDedupeCobranca("parcela_vencer", hoje, grupo.boletos.map((b) => String(b.id))),
        clienteId: grupo.clienteId,
        tipo: "parcela_vencer",
        titulo,
        mensagem,
        emoji: template.emoji ?? "💳",
        destino: "pagamentos",
        referenciaId: unica ? principal.id : null,
        url: unica ? `/agenda?abrirComprovante=${encodeURIComponent(principal.id)}` : "/agenda?destino=pagamentos",
        tag: `parcelas-vencer-${grupo.clienteId}-${hoje}`,
        action: unica ? "upload_receipt" : null,
      });
      acumularPush(push, resultado.push);
      enviadas++;
      parcelasIncluidas += grupo.boletos.length;
      porDiasParaVencer[String(diasParaVencer)] = (porDiasParaVencer[String(diasParaVencer)] ?? 0) + 1;
    } catch (error) {
      if (error instanceof AvisoJaRegistrado) ignoradas++;
      else {
        falhas++;
        console.error("Falha ao registrar lembrete de vencimento:", error);
      }
    }
  }
  return { executado: true, enviadas, clientesNotificadas: enviadas, parcelasIncluidas, ignoradas, unificadasNoAtraso, falhas, porDiasParaVencer, push, data: hoje };
}

async function executarAtrasos(env: Env, db: Db, forcar = false) {
  const config = await carregarConfig(db);
  if (!config.atraso_habilitado && !forcar) {
    return { executado: true, habilitado: false, enviadas: 0, clientesNotificadas: 0, parcelasIncluidas: 0, ignoradas: 0, falhas: 0, porDiasAtraso: {}, push: novoResumoPush(), mensagem: "O atraso automático está desligado; nenhum aviso foi enviado." };
  }

  const frequenciaHoras = Math.max(1, Number(config.frequencia_atraso_horas || 24));
  const intervaloRecorrenteDias = Math.min(30, Math.max(1, Math.round(Number(config.atraso_recorrente_intervalo_dias) || 1)));
  const cooldownHoras = limitarHoras(config.envio_imediato_cooldown_horas, COOLDOWN_ENVIO_IMEDIATO_PADRAO_HORAS);
  const hoje = hojeSaoPaulo();
  // Janela da chave de deduplicação: a hora UTC do início da rodada. Avisos legítimos ficam ao menos
  // 1 h distantes (intervalo mínimo), então só rodadas simultâneas caem na mesma chave.
  const horaDaRodada = new Date().toISOString().slice(0, 13);
  // Paginado (SL-08): o PostgREST corta em 1.000 linhas e clientes ficariam sem cobrança em silêncio.
  const [{ data: templates, error: templatesError }, leituraBoletos] = await Promise.all([
    db.from("notificacao_templates")
      .select("id,dias_referencia,titulo,corpo,titulo_multiplas,corpo_multiplas,emoji,updated_at")
      .eq("tipo", "parcela_atrasada").eq("is_active", true)
      .order("dias_referencia", { ascending: true }).order("updated_at", { ascending: false }),
    lerTodasAsLinhas<any>(() => db.from("boletos")
      .select("id,cliente_id,numero_parcela,total_parcelas,valor,status,suspensa,data_vencimento,clientes(nome_completo,status_contrato,ativo)")
      .lt("data_vencimento", hoje).eq("status", "nao_pago")
      .order("data_vencimento", { ascending: true })),
  ]);
  if (templatesError) throw new Error(templatesError.message);
  const boletos = exigirLeituraCompleta(leituraBoletos, "Parcelas em atraso");

  let enviadas = 0, ignoradas = 0, falhas = 0, parcelasIncluidas = 0;
  const porDiasAtraso: Record<string, number> = {};
  const push = novoResumoPush();

  for (const grupo of agruparBoletosNotificaveis((boletos ?? []) as any[])) {
    const principal = grupo.boletos[0];
    const diff = diferencaDias(String(principal.data_vencimento), hoje);
    const diasAtraso = diff == null ? 0 : Math.max(0, -diff);
    const template = escolherTemplateAtraso((templates ?? []) as any[], diasAtraso);
    if (!template) continue;

    // 31+ dias: o texto é único e o intervalo entre avisos é configurável.
    const janelaHoras = diasAtraso >= DIA_RECORRENTE ? Math.max(frequenciaHoras, intervaloRecorrenteDias * 24 - 1) : frequenciaHoras;
    const boletoIds = grupo.boletos.map((b) => String(b.id));
    if (forcar) {
      // Envio imediato: pula o intervalo da régua, nunca o cooldown (e nunca fica mais rígido que a régua).
      const desde = new Date(Date.now() - Math.min(janelaHoras, cooldownHoras) * 60 * 60 * 1000).toISOString();
      if (jaCobradaNoIntervalo(boletoIds, await parcelasCobradasDesde(db, grupo.clienteId, "parcela_atrasada", desde))) { ignoradas++; continue; }
    } else {
      const corte = new Date(Date.now() - janelaHoras * 60 * 60 * 1000).toISOString();
      const { data: recent, error: recentError } = await db.from("notificacao_logs").select("id")
        .eq("cliente_id", grupo.clienteId).eq("tipo", "parcela_atrasada")
        .gte("created_at", corte).limit(1);
      if (recentError) throw new Error(recentError.message);
      if (recent?.length) { ignoradas++; continue; }
    }

    const { titulo, mensagem } = montarMensagemUnificada(template, grupo.boletos, hoje, grupo.cliente?.nome_completo);
    try {
      const unica = grupo.boletos.length === 1;
      const resultado = await registrarNotificacao(env, db, {
        chaveDedupe: await chaveDedupeCobranca("parcela_atrasada", horaDaRodada, boletoIds),
        clienteId: grupo.clienteId,
        tipo: "parcela_atrasada",
        titulo,
        mensagem,
        emoji: template.emoji ?? "💳",
        destino: "pagamentos",
        referenciaId: unica ? principal.id : null,
        url: unica ? `/agenda?abrirComprovante=${encodeURIComponent(principal.id)}` : "/agenda?destino=pagamentos",
        tag: `parcelas-atrasadas-${grupo.clienteId}`,
        action: unica ? "upload_receipt" : null,
      });
      acumularPush(push, resultado.push);
      enviadas++;
      parcelasIncluidas += grupo.boletos.length;
      porDiasAtraso[String(diasAtraso)] = (porDiasAtraso[String(diasAtraso)] ?? 0) + 1;
    } catch (error) {
      if (error instanceof AvisoJaRegistrado) ignoradas++;
      else {
        falhas++;
        console.error("Falha ao registrar notificação de atraso:", error);
      }
    }
  }

  return { executado: true, habilitado: true, enviadas, clientesNotificadas: enviadas, parcelasIncluidas, ignoradas, falhas, frequencia_horas: frequenciaHoras, forcaram_envio: forcar, ...(forcar ? { cooldown_horas: cooldownHoras } : {}), porDiasAtraso, push };
}

function contextoCentral(env: Env, db: Db, ator: string): Contexto {
  return { env, db, ator, enviar: registrarNotificacao, reenviarPush: enviarPushParaClienteTodosCanais };
}

export async function executarAutomacaoNotificacoes(env: Env, acao: AcaoAutomacao) {
  const db = createServiceSupabaseClient(env);
  if (acao === "central_rotina") return rotinaFinanceira(contextoCentral(env, db, "sistema:rotina"));
  // Com a Central de lotes ligada, a rotina automática direta não envia (evita cobrança dupla).
  if ((await carregarConfigCentral(db)).ativa) {
    return { executado: false, ignorado: "central_de_lotes_ativa", mensagem: "A Central de Notificações (lotes com aprovação) está ligada; a rotina automática direta não envia." };
  }
  if (acao === "verificar_momentos_especiais") return executarVencimentos(env, db);
  if (acao !== "enviar_agora_todas") return executarAtrasos(env, db);
  // Envio em massa forçado: um por vez, no máximo a cada INTERVALO_MINIMO_ENVIO_MASSA_MIN.
  const reserva = await reservarEnvioEmMassa(db);
  if (!reserva.ok) {
    return { executado: false, bloqueado: reserva.status === 409 ? "envio_em_massa_recente" : "trava_indisponivel", status: reserva.status, erro: reserva.erro, minutosDesdeUltimo: reserva.minutosDesdeUltimo };
  }
  try {
    return await executarAtrasos(env, db, true);
  } catch (error) {
    // A rodada não terminou: libera a trava para uma nova tentativa (o cooldown por cliente segue valendo).
    await db.rpc("integracao_liberar_trava", { p_nome: TRAVA_ENVIO_MASSA }).then(() => undefined, () => undefined);
    throw error;
  }
}

type ResultadoAutomacao = Record<string, any>;

/** Resposta HTTP da automação: envio em massa recusado pela trava vira 409/503 com o motivo real. */
function respostaAutomacao(resultado: ResultadoAutomacao) {
  if (resultado.bloqueado) return json({ erro: resultado.erro, codigo: resultado.bloqueado, minutosDesdeUltimo: resultado.minutosDesdeUltimo ?? null }, Number(resultado.status) || 409);
  return json(resultado);
}

/** Auditoria de cada execução da automação (logs_alteracoes): quem, se forçou, quantos e por quê. */
async function auditarExecucaoAutomacao(db: Db, usuario: string, acao: AcaoAutomacao, r: ResultadoAutomacao) {
  try {
    const { error } = await db.from("logs_alteracoes").insert({
      usuario,
      acao: "executou_automacao_notificacoes",
      entidade: "notificacoes_cliente",
      detalhes: {
        acao,
        forcar: acao === "enviar_agora_todas",
        executado: r.executado !== false,
        enviadas: Number(r.enviadas ?? 0),
        ignoradas: Number(r.ignoradas ?? 0),
        falhas: Number(r.falhas ?? 0),
        parcelas_incluidas: Number(r.parcelasIncluidas ?? 0),
        cooldown_horas: r.cooldown_horas ?? null,
        motivo: r.bloqueado ?? r.ignorado ?? (r.habilitado === false ? "automacao_desligada" : r.motivo ?? null),
      },
    });
    if (error) console.error("Falha ao registrar auditoria da automação de notificações:", error.message);
  } catch (error) {
    console.error("Falha ao registrar auditoria da automação de notificações:", error);
  }
}

export async function adminNotificacoes(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;

  if (path === "/api/internal/notificacoes/automacao") {
    if (request.method !== "POST") return json({ erro: "Método não suportado." }, 405);
    if (!cronAuthorized(request, env)) return json({ erro: "Cron não autorizado." }, 401);
    const body = await parse(request);
    const acao = String(body.acao || "") as AcaoAutomacao;
    if (!["verificar_atrasos", "verificar_momentos_especiais", "enviar_agora_todas", "central_rotina"].includes(acao)) return json({ erro: "Ação inválida." }, 400);
    try {
      const resultado = await executarAutomacaoNotificacoes(env, acao);
      // O envio em massa sempre fica na auditoria, também quando vem do agendador externo.
      if (acao === "enviar_agora_todas") await auditarExecucaoAutomacao(createServiceSupabaseClient(env), "sistema:automacao-interna", acao, resultado);
      return respostaAutomacao(resultado);
    }
    catch (error) { console.error("Falha na automação de notificações:", error); return json({ erro: "Falha ao executar automação." }, 500); }
  }

  // Entrega do Web Push dos avisos gravados pelo banco (notificar_cliente, migration_093). O banco chama
  // com o Bearer do cofre (sra_luck_cron_secret): o mesmo portão das rotinas agendadas (cron-auth.ts).
  if (path === "/api/internal/notificacoes/despachar") {
    if (request.method !== "POST" && request.method !== "GET") return json({ erro: "Método não suportado." }, 405);
    const recusa = await recusaRotinaAgendada(request, env);
    if (recusa) return recusa;
    const body = request.method === "POST" ? await parse(request) : {};
    const notificacaoId = typeof body.notificacaoId === "string" && /^[0-9a-f-]{36}$/i.test(body.notificacaoId) ? body.notificacaoId : undefined;
    return json(await despacharPushPendentes(env, { notificacaoId, limite: notificacaoId ? 1 : 50 }));
  }

  // Rotina diária (pg_cron do banco, migration_120; ou Vercel Cron). Com a Central de lotes ligada,
  // libera a fila e prepara o lote do dia (aprovação conforme a Central). Com ela desligada, envia os
  // lembretes de atraso e de vencimento pela automação direta, que respeita as chaves
  // atraso_habilitado/parcela_habilitada e o intervalo entre avisos. Antes, com a Central desligada,
  // a rotina não fazia nada e nenhum lembrete automático saiu desde 24/09/2026.
  if (path === "/api/cron/notificacoes-financeiras") {
    if (request.method !== "GET" && request.method !== "POST") return json({ erro: "Método não suportado." }, 405);
    const recusa = await recusaRotinaAgendada(request, env);
    if (recusa) return recusa;
    try {
      const db = createServiceSupabaseClient(env);
      const central = (await carregarConfigCentral(db)).ativa
        ? { central: await executarAutomacaoNotificacoes(env, "central_rotina") }
        : { atrasos: await executarAutomacaoNotificacoes(env, "verificar_atrasos"), vencimentos: await executarAutomacaoNotificacoes(env, "verificar_momentos_especiais") };
      const push = await despacharPushPendentes(env, { limite: 50 }).catch(() => null);
      return json({ ...central, pushPendentes: push });
    }
    catch (error) { console.error("Falha na rotina da Central de Notificações:", error); return json({ erro: "Falha ao executar a rotina." }, 500); }
  }

  if (path.match(/^\/api\/admin\/boletos\/[^/]+\/comprovante$/) && request.method === "GET") {
    const admin = await adminId(request, env); if (!admin) return json({ erro: "Sessão administrativa expirada." }, 401);
    const colaborador = await buscarColaboradorAdminAtivo(admin, env).catch(() => null);
    if (!colaborador || (!temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.FINANCEIRO_VALIDAR_COMPROVANTE) && !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.FINANCEIRO_BAIXA_MANUAL))) {
      return json({ erro: "Seu papel não tem permissão para visualizar comprovantes financeiros." }, 403);
    }
    const match = path.match(/^\/api\/admin\/boletos\/([^/]+)\/comprovante$/); const id = decodeURIComponent(match![1]);
    const db = createServiceSupabaseClient(env);
    const { data: boleto, error: boletoError } = await db.from("boletos_todos").select("comprovante_url").eq("id", id).maybeSingle();
    if (boletoError) return json({ erro: "Não foi possível localizar o comprovante." }, 500);
    if (!boleto?.comprovante_url) return json({ erro: "Comprovante não encontrado." }, 404);
    const { data, error } = await db.storage.from("boletos-clientes").createSignedUrl(boleto.comprovante_url, 300);
    if (error || !data?.signedUrl) return json({ erro: "Não foi possível gerar o link do comprovante." }, 500);
    return Response.redirect(data.signedUrl, 302);
  }

  if (!path.startsWith("/api/admin/notificacoes")) return null;
  const admin = await adminId(request, env);
  if (!admin) return json({ erro: "Sessão administrativa expirada." }, 401);
  const mutating = ["POST", "PATCH", "DELETE"].includes(request.method);
  if (mutating && !sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
  let atorNotificacoes: string | null = null;
  if (mutating) {
    const colaborador = await buscarColaboradorAdminAtivo(admin, env).catch(() => null);
    if (!colaborador || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.NOTIFICACOES_GERENCIAR)) {
      return json({ erro: "Seu papel não tem permissão para gerenciar notificações." }, 403);
    }
    // Ações vindas do Dev Console ficam com o operador técnico (dev-console:<id>) na auditoria.
    atorNotificacoes = colaborador.id === DEV_CONSOLE_SYNTHETIC_COLABORADOR_ID ? colaborador.auth_user_id : colaborador.id;
  }
  const db = createServiceSupabaseClient(env);

  if (path === "/api/admin/notificacoes/lotes" || path.startsWith("/api/admin/notificacoes/lotes/")) {
    return lotesApi(request, env, db, path, atorNotificacoes ?? `admin:${admin}`);
  }

  if (path === "/api/admin/notificacoes/automacao") {
    if (request.method === "GET") {
      const [cfg, templates, logs, clientes, atrasadas, aVencer, subscriptions, eventos] = await Promise.all([
        db.from("notificacoes_config").select("chave,valor,tipo"),
        db.from("notificacao_templates").select("*").in("tipo", ["parcela_vencer", "parcela_atrasada"]).order("tipo").order("dias_referencia"),
        db.from("notificacao_logs").select("id,cliente_id,tipo,titulo,corpo,status,erro_mensagem,push_enviadas,push_falhas,push_status,created_at,clientes(nome_completo)").order("created_at", { ascending: false }).limit(200),
        lerTodasAsLinhas<any>(() => db.from("clientes").select("id,nome_completo,telefone,ativo").eq("ativo", true).order("nome_completo")),
        db.from("boletos").select("id", { count: "exact", head: true }).lt("data_vencimento", hojeSaoPaulo()).eq("status", "nao_pago"),
        db.from("boletos").select("id", { count: "exact", head: true }).gte("data_vencimento", hojeSaoPaulo()).lte("data_vencimento", adicionarDiasCivil(hojeSaoPaulo(), 2)).eq("status", "nao_pago"),
        db.from("web_push_subscriptions").select("id", { count: "exact", head: true }),
        db.from("notificacao_eventos").select("*").order("categoria").order("chave"),
      ]);
      if (cfg.error || templates.error || logs.error || clientes.error || atrasadas.error || aVencer.error || subscriptions.error) return json({ erro: "Não foi possível carregar o painel de notificações." }, 500);
      const raw = Object.fromEntries((cfg.data ?? []).map((x: any) => [x.chave, x.valor]));
      return json({
        config: { atraso_habilitado: raw.atraso_habilitado !== "false", frequencia_atraso_horas: Number(raw.frequencia_atraso_horas ?? 24), max_tentativas: Number(raw.max_tentativas ?? 3), atraso_recorrente_intervalo_dias: Number(raw.atraso_recorrente_intervalo_dias ?? 1), envio_imediato_cooldown_horas: limitarHoras(raw.envio_imediato_cooldown_horas, COOLDOWN_ENVIO_IMEDIATO_PADRAO_HORAS) },
        envioImediato: { intervaloMinimoMin: INTERVALO_MINIMO_ENVIO_MASSA_MIN },
        templates: templates.data ?? [], padroes: TEMPLATES_PADRAO, variaveis: VARIAVEIS_TEMPLATE, diaRecorrente: DIA_RECORRENTE, logs: logs.data ?? [], clientes: clientes.data ?? [], atrasadas: atrasadas.count ?? 0, aVencer: aVencer.count ?? 0,
        pushSubscriptions: subscriptions.count ?? 0,
        pushChannels: await statusCanaisPush(env),
        // Avisos da jornada (migration_093). Ausente = estrutura ainda não aplicada neste ambiente.
        eventos: eventos.error ? null : eventos.data ?? [], eventosPadrao: EVENTOS_PADRAO, categoriasEventos: NOMES_CATEGORIA,
      });
    }

    if (request.method === "PATCH") {
      const b = await parse(request);
      const values = {
        atraso_habilitado: b.atraso_habilitado !== undefined ? Boolean(b.atraso_habilitado) : undefined,
        frequencia_atraso_horas: b.frequencia_atraso_horas !== undefined ? Math.max(1, Number(b.frequencia_atraso_horas) || 24) : undefined,
        max_tentativas: b.max_tentativas !== undefined ? Math.max(1, Number(b.max_tentativas) || 3) : undefined,
        atraso_recorrente_intervalo_dias: b.atraso_recorrente_intervalo_dias !== undefined ? Math.min(30, Math.max(1, Math.round(Number(b.atraso_recorrente_intervalo_dias) || 1))) : undefined,
        envio_imediato_cooldown_horas: b.envio_imediato_cooldown_horas !== undefined ? limitarHoras(b.envio_imediato_cooldown_horas, COOLDOWN_ENVIO_IMEDIATO_PADRAO_HORAS) : undefined,
      };
      if (Object.values(values).every((valor) => valor === undefined)) return json({ erro: "Configuração inválida." }, 400);
      const antes = configAutomacao(await carregarConfig(db));
      let falha: unknown = null;
      for (const [chave, valor] of Object.entries(values)) {
        if (valor === undefined) continue;
        const { error } = await db.from("notificacoes_config").upsert({ chave, valor: String(valor), tipo: typeof valor === "boolean" ? "boolean" : "number" }, { onConflict: "chave" });
        if (error) { falha = error; break; }
      }
      const config = await carregarConfig(db);
      // Antes/depois na auditoria, também quando a gravação parou no meio.
      await db.from("logs_alteracoes").insert({
        usuario: atorNotificacoes ?? `admin:${admin}`, acao: "alterou_config_automacao_notificacoes", entidade: "notificacoes_config",
        detalhes: { antes, depois: configAutomacao(config), ...(falha ? { gravacao_incompleta: true } : {}) },
      });
      if (falha) return json({ erro: publicError(falha) }, 400);
      return json({ config, mensagem: "Configurações salvas." });
    }

    if (request.method === "POST") {
      const b = await parse(request);
      const acao = String(b.acao || "") as AcaoAutomacao;
      if (!["verificar_atrasos", "verificar_momentos_especiais", "enviar_agora_todas"].includes(acao)) return json({ erro: "Ação inválida." }, 400);
      const ator = atorNotificacoes ?? `admin:${admin}`;
      try {
        const resultado = await executarAutomacaoNotificacoes(env, acao);
        await auditarExecucaoAutomacao(db, ator, acao, resultado);
        return respostaAutomacao(resultado);
      } catch (error) {
        await auditarExecucaoAutomacao(db, ator, acao, { executado: false, motivo: "erro" });
        return json({ erro: publicError(error, "Falha ao executar automação.") }, 500);
      }
    }
  }

  if (path === "/api/admin/notificacoes/templates" && request.method === "PATCH") {
    const b = await parse(request); if (!b.id) return json({ erro: "Template não informado." }, 400);
    const erroTexto = [
      b.titulo !== undefined ? validarTextoTemplate("Título", b.titulo, 80, true) : null,
      b.corpo !== undefined ? validarTextoTemplate("Mensagem", b.corpo, 300, true) : null,
      b.titulo_multiplas !== undefined ? validarTextoTemplate("Título (várias parcelas)", b.titulo_multiplas, 80, false) : null,
      b.corpo_multiplas !== undefined ? validarTextoTemplate("Mensagem (várias parcelas)", b.corpo_multiplas, 300, false) : null,
    ].find(Boolean);
    if (erroTexto) return json({ erro: erroTexto }, 400);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const k of ["titulo", "corpo", "titulo_multiplas", "corpo_multiplas", "emoji"]) if (b[k] !== undefined) patch[k] = typeof b[k] === "string" ? b[k].trim() || null : b[k];
    if (b.is_active !== undefined) patch.is_active = Boolean(b.is_active);
    const { data, error } = await db.from("notificacao_templates").update(patch).eq("id", b.id).select("*").single();
    if (error) return json({ erro: publicError(error) }, 400);
    await db.from("logs_alteracoes").insert({ usuario: atorNotificacoes ?? `admin:${admin}`, acao: "editou_template_notificacao", entidade: "notificacao_templates", entidade_id: String(b.id), detalhes: { campos: Object.keys(patch).filter((k) => k !== "updated_at") } });
    return json({ template: data, mensagem: "Template atualizado." });
  }

  if (path === "/api/admin/notificacoes/eventos" && request.method === "PATCH") {
    const b = await parse(request);
    const chave = String(b.chave ?? "");
    const padrao = EVENTOS_PADRAO.find((e) => e.chave === chave);
    if (!padrao) return json({ erro: "Aviso não encontrado." }, 404);
    const permitidas = new Set(padrao.variaveis);
    const conferir = (campo: string, texto: unknown, limite: number) => validarTextoTemplate(campo, texto, limite, true, permitidas);
    const erroTexto = [b.titulo !== undefined ? conferir("Título", b.titulo, 80) : null, b.corpo !== undefined ? conferir("Mensagem", b.corpo, 300) : null].find(Boolean);
    if (erroTexto) return json({ erro: erroTexto }, 400);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const k of ["titulo", "corpo", "emoji"]) if (typeof b[k] === "string") patch[k] = b[k].trim();
    if (b.is_active !== undefined) patch.is_active = Boolean(b.is_active);
    const { data, error } = await db.from("notificacao_eventos").update(patch).eq("chave", chave).select("*").single();
    if (error) return json({ erro: publicError(error) }, 400);
    await db.from("logs_alteracoes").insert({ usuario: atorNotificacoes ?? `admin:${admin}`, acao: "editou_aviso_jornada", entidade: "notificacao_eventos", detalhes: { chave, campos: Object.keys(patch).filter((k) => k !== "updated_at") } });
    return json({ evento: data, mensagem: "Aviso atualizado." });
  }

  if (path === "/api/admin/notificacoes/templates" && request.method === "POST") {
    const b = await parse(request);
    const tipo = String(b.tipo ?? "").trim(), titulo = String(b.titulo ?? "").trim(), corpo = String(b.corpo ?? "").trim();
    if (!tipo || !titulo || !corpo) return json({ erro: "Tipo, título e corpo são obrigatórios." }, 400);
    const { data, error } = await db.from("notificacao_templates").insert({ tipo, dias_referencia: b.diasReferencia != null ? Number(b.diasReferencia) : null, titulo, corpo, emoji: b.emoji ?? "💬", is_active: b.isActive !== false }).select("*").single();
    if (error) return json({ erro: publicError(error) }, 400);
    return json({ template: data, mensagem: "Template criado." }, 201);
  }

  if (path === "/api/admin/notificacoes/enviar" && request.method === "POST") {
    const b = await parse(request);
    const clienteId = String(b.clienteId || ""), titulo = String(b.titulo || "").trim(), mensagem = String(b.mensagem || "").trim();
    if (!clienteId || !titulo || !mensagem) return json({ erro: "Cliente, título e mensagem são obrigatórios." }, 400);
    const { data: cliente, error: ce } = await db.from("clientes").select("id,nome_completo").eq("id", clienteId).maybeSingle();
    if (ce || !cliente) return json({ erro: "Cliente não encontrada." }, 404);
    try {
      const resultado = await registrarNotificacao(env, db, { clienteId, tipo: "manual", titulo: titulo.slice(0, 200), mensagem: mensagem.slice(0, 5000), emoji: "📬", destino: "agenda", url: "/agenda" });
      await db.from("logs_alteracoes").insert({
        usuario: atorNotificacoes ?? `admin:${admin}`,
        acao: "enviou_notificacao_manual",
        entidade: "notificacoes_cliente",
        entidade_id: resultado.notificacao.id,
        detalhes: { cliente_id: cliente.id, pushStatus: resultado.pushStatus, pushEnviadas: resultado.push.enviadas },
      });
      return json({ notificacao: resultado.notificacao, cliente: { id: cliente.id, nome: cliente.nome_completo }, push: resultado.push, pushStatus: resultado.pushStatus, mensagem: "Notificação registrada e Web Push processado." });
    } catch (error) {
      return json({ erro: publicError(error, "Não foi possível enviar a notificação.") }, 500);
    }
  }

  return null;
}

function respostaLote(resultado: { ok: boolean; status?: number | string } & Record<string, unknown>, sucesso = 200) {
  if (!resultado.ok) return json({ erro: resultado.erro, codigo: resultado.codigo, ...(resultado.fatos ? { fatos: resultado.fatos } : {}) }, Number(resultado.status) || 400);
  return json(resultado, sucesso);
}

/** Rotas da Central de Notificações (lotes). O gate de sessão e de permissão já rodou em adminNotificacoes. */
async function lotesApi(request: Request, env: Env, db: Db, path: string, ator: string): Promise<Response> {
  const ctx = contextoCentral(env, db, ator);
  const url = new URL(request.url);

  if (path === "/api/admin/notificacoes/lotes" && request.method === "GET") {
    const lotes = await listarLotes(db, Number(url.searchParams.get("limite")) || 20);
    if (!lotes) return json({ erro: "A estrutura de lotes ainda não foi aplicada neste ambiente (migration_088).", codigo: "migration_088" }, 409);
    return json({ lotes, config: await carregarConfigCentral(db), segmentos: SEGMENTOS });
  }
  if (path === "/api/admin/notificacoes/lotes/config") {
    if (request.method === "GET") return json({ config: await carregarConfigCentral(db), segmentos: SEGMENTOS });
    if (request.method !== "POST") return json({ erro: "Método não suportado." }, 405);
    const validacao = validarAlteracaoConfig(await parse(request));
    if (!validacao.ok) return json({ erro: validacao.erro }, 400);
    const antes = await carregarConfigCentral(db);
    for (const linha of validacao.linhas) {
      const { error } = await db.from("notificacoes_config").upsert(linha, { onConflict: "chave" });
      if (error) return json({ erro: publicError(error) }, 400);
    }
    const depois = await carregarConfigCentral(db);
    await db.from("logs_alteracoes").insert({ usuario: ator, acao: "alterou_config_central_notificacoes", entidade: "notificacoes_config", detalhes: { antes, depois } });
    return json({ config: depois, mensagem: "Configuração salva." });
  }
  if (path === "/api/admin/notificacoes/lotes/auditoria" && request.method === "GET") {
    const { data, error } = await db.from("logs_alteracoes").select("usuario,acao,entidade,detalhes,created_at")
      .in("entidade", ["notificacao_lotes", "notificacoes_config"]).order("created_at", { ascending: false }).limit(100);
    if (error) return json({ erro: "Não foi possível ler a auditoria agora." }, 500);
    return json({ eventos: data ?? [] });
  }
  if (path === "/api/admin/notificacoes/lotes/preparar" && request.method === "POST") {
    return respostaLote(await prepararLote(ctx, "manual"), 201);
  }

  const m = path.match(/^\/api\/admin\/notificacoes\/lotes\/([0-9a-f-]{36})(?:\/(gerar|aprovar|cancelar|reprocessar-falhas|chat|explicar|itens\/([0-9a-f-]{36})\/editar))?$/);
  if (!m) return json({ erro: "Rota não encontrada." }, 404);
  const [, loteId, acao, itemId] = m;
  if (!acao) {
    if (request.method !== "GET") return json({ erro: "Método não suportado." }, 405);
    const detalhe = await detalharLote(db, loteId);
    return detalhe ? json(detalhe) : json({ erro: "Lote não encontrado." }, 404);
  }
  if (request.method !== "POST") return json({ erro: "Método não suportado." }, 405);
  const body = await parse(request);
  try {
    if (acao === "gerar") return respostaLote(await gerarMensagens(ctx, loteId, { instrucao: body.instrucao, segmento: body.segmento }));
    if (acao === "aprovar") return respostaLote(await aprovarLote(ctx, loteId));
    if (acao === "cancelar") return respostaLote(await cancelarLote(ctx, loteId));
    if (acao === "reprocessar-falhas") return respostaLote(await reprocessarFalhas(ctx, loteId));
    if (acao === "chat") return respostaLote(await conversarSobreLote(ctx, loteId, body.mensagem, body.historico));
    if (acao === "explicar") return respostaLote(await explicarLote(ctx, loteId));
    return respostaLote(await editarItem(ctx, loteId, itemId, body.mensagem));
  } catch (error) {
    return json({ erro: publicError(error, "Falha ao processar o lote.") }, 500);
  }
}
