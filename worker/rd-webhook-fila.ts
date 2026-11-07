/**
 * Fila do webhook do RD Station (migration_125). Contexto: docs/RD-WEBHOOK-FILA.md.
 *
 * Entre 29/09 e 01/10/2026 a Vercel registrou ~16 mil "Task timed out after 300 seconds": o webhook
 * processava a negociação inteira DENTRO da requisição (o waitUntil nunca chegava ao Worker na
 * Vercel), relia todas as vendas (19 mil+) a cada evento e disputava o limite de 120 consultas/min do
 * RD com a importação. O RD manda rajadas de eventos idênticos (mesma versão, transaction_uuid
 * diferente): cada um virava um processamento completo.
 *
 * Agora:
 *   1. o webhook autentica, valida e GRAVA o evento em integracao_fila (persistência antes da
 *      resposta: se a gravação falhar, responde 503 e o RD reenvia; nunca 2xx sem o evento salvo);
 *   2. responde 202 em centenas de milissegundos;
 *   3. este processador consome a fila fora da resposta, com orçamento curto:
 *        - logo depois da resposta (waitUntil), se a requisição trouxe o contexto;
 *        - pelo gatilho do banco quando um evento entra na fila, e 1x/dia pelo pg_cron (retentativas
 *          adiadas), só quando há job devido (migration_126; antes era a cada minuto).
 *
 * Garantias:
 *   - idempotência: chave_idempotencia UNIQUE pela versão do evento (evento + negociação + conteúdo do
 *     documento, que inclui updated_at). Reenvio com o mesmo transaction_uuid ou rajada idêntica com
 *     outro transaction_uuid = o mesmo job. A venda continua protegida por novas_vendas.rd_station_id
 *     UNIQUE e as pendências pela RPC idempotente;
 *   - concorrência: uma drenagem por vez (integracao_tentar_trava) e, no banco, no máximo um job
 *     "processando" por negociação (RPC integracao_fila_rd_reivindicar, com advisory lock e lease);
 *     a conclusão só vale para quem ainda detém o job (cerca por estado + tentativas);
 *   - fora de ordem: processa o evento mais novo de cada negociação relendo a negociação ATUAL no RD;
 *     os anteriores pendentes são encerrados como superados. Sem a leitura do RD, um evento mais
 *     antigo que o snapshot gravado não sobrescreve nada;
 *   - retentativa: backoff exponencial (30 s, 2 min, 8 min, 30 min…) até max_tentativas; depois
 *     "erro" (dead-letter) e pendência negociacao_com_erro no Dev Console. Erro permanente não repete;
 *   - RD continua SOMENTE LEITURA: só GET (rdGet).
 */
import { carregarIndice, carregarIndiceDaNegociacao, importarDoWebhook, type IndiceDedupe } from "./crm-importacao";
import { configDaFuncao, type ConfigCrm } from "./integracoes-registro";
import { funilRdProibido } from "./crm-fechamento";
import { registrarPendencia } from "./integracao-pendencias";
import { createLogger, getRequestId, requestLogger, type Logger } from "./logger";
import { objectValue, rdGet, registrarEvento, statusEntradaWebhook, stringValue, type RdDealSnapshot } from "./rd-station-readonly";
import { createServiceSupabaseClient, type Env } from "./supabase";

type Json = Record<string, any>;
type Db = ReturnType<typeof createServiceSupabaseClient>;
type BackgroundContext = { waitUntil?: (p: Promise<unknown>) => void };
type LerContatos = (ids: string[]) => Promise<{ contatos: Map<string, Json>; falhas: Set<string>; limitadas?: Set<string> }>;

export const PROVEDOR_FILA = "rd_station";
export const OPERACAO_FILA = "webhook_negociacao";
/** Uma drenagem por vez em todas as instâncias. Maior que orçamento + prazo de um job. */
export const TRAVA_FILA = "rd_webhook_fila";
const TRAVA_SEGUNDOS = 120;
/** Enquanto "processando", o job pertence a quem o reivindicou até o lease vencer. */
export const LEASE_SEGUNDOS = 120;
export const MAX_TENTATIVAS = 6;
/** Um job travado (RD ou banco sem responder) é abandonado e reagendado depois disto. */
export const PRAZO_JOB_MS = 30_000;
export const LOTE_FILA = 10;
/** Rodada logo depois do 202 do webhook (dentro do limite da função, longe dos 300 s). */
export const ORCAMENTO_APOS_WEBHOOK_MS = 20_000;
/** Rodada do pg_cron (a cada minuto, só com job devido). */
export const ORCAMENTO_AGENDADO_MS = 45_000;

/** Erros que não mudam com o tempo: não adianta repetir. */
const NAO_RETENTAVEIS = new Set(["PAYLOAD_INVALIDO", "EVENTO_INCOMPATIVEL", "RD_HTTP_400", "RD_HTTP_422"]);
/** Sinais de que o RD (ou a rede) está sobrecarregado: a drenagem para e deixa o resto para depois. */
const INTERROMPEM_DRENAGEM = new Set(["RD_HTTP_429", "RD_TIMEOUT", "RD_REDE_INDISPONIVEL", "JOB_TIMEOUT"]);

const EVENTO_RE = /^crm_deal_[a-z_]{1,40}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export class ErroFilaRd extends Error {
  constructor(public readonly codigo: string, public readonly retentavel: boolean) { super(codigo); }
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

// ------------------------------------------------------------------ recepção

export type EventoWebhookRd = { evento: string; dealId: string; transacao: string | null; atualizadoEm: string | null; payload: Json };

/** Estrutura mínima para virar job. Sem ela, o evento é impossível de processar (400, sem retentativa). */
export function validarEventoWebhookRd(payload: unknown): { ok: true; evento: EventoWebhookRd } | { ok: false; motivo: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, motivo: "payload_nao_objeto" };
  const p = payload as Json;
  const evento = stringValue(p.event_name);
  if (!EVENTO_RE.test(evento)) return { ok: false, motivo: "evento_nao_suportado" };
  const documento = p.document;
  if (!documento || typeof documento !== "object" || Array.isArray(documento)) return { ok: false, motivo: "documento_ausente" };
  const dealId = stringValue((documento as Json).id);
  if (!ID_RE.test(dealId)) return { ok: false, motivo: "negociacao_sem_id" };
  const transacao = stringValue(p.transaction_uuid) || null;
  if (transacao && transacao.length > 128) return { ok: false, motivo: "transacao_invalida" };
  return { ok: true, evento: { evento, dealId, transacao, atualizadoEm: stringValue((documento as Json).updated_at) || null, payload: p } };
}

function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(Object.keys(valor as Json).sort().map((k) => [k, canonico((valor as Json)[k])]));
  }
  return valor;
}

/**
 * Chave da VERSÃO do evento: tipo + negociação + conteúdo do documento (inclui updated_at).
 * Em 25/09–01/10, 68% das entregas eram a mesma versão com outro transaction_uuid (rajadas do RD,
 * ~0,2 s entre si): com a chave só por transaction_uuid, cada uma era processada do zero.
 */
export async function chaveIdempotenciaRd(e: EventoWebhookRd): Promise<string> {
  const material = JSON.stringify([e.evento, e.dealId, canonico(objectValue(e.payload.document))]);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material)));
  const hex = Array.from(hash).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${PROVEDOR_FILA}:webhook:${e.evento}:${e.dealId}:${hex.slice(0, 40)}`;
}

export type ResultadoEnfileirar =
  | { estado: "enfileirado"; id: string; chave: string }
  | { estado: "duplicado"; chave: string }
  | { estado: "falhou"; codigo: string };

/** Persistência mínima e durável ANTES da resposta. Duplicata é decidida pelo UNIQUE do banco. */
export async function enfileirarEventoRd(db: Db, e: EventoWebhookRd, agora = new Date()): Promise<ResultadoEnfileirar> {
  const chave = await chaveIdempotenciaRd(e);
  const iso = agora.toISOString();
  try {
    const { data, error } = await db.from("integracao_fila").insert({
      provedor: PROVEDOR_FILA, operacao: OPERACAO_FILA, grupo: e.dealId, chave_idempotencia: chave,
      estado: "pendente", tentativas: 0, max_tentativas: MAX_TENTATIVAS, proxima_tentativa_em: iso,
      criado_por: "sistema:rd_station_webhook",
      payload: { evento: e.evento, deal_id: e.dealId, transaction_uuid: e.transacao, atualizado_em: e.atualizadoEm, recebido_em: iso, webhook: e.payload },
    }).select("id").single();
    if (error) {
      if ((error as { code?: string }).code === "23505") return { estado: "duplicado", chave };
      return { estado: "falhou", codigo: "FILA_INDISPONIVEL" };
    }
    return { estado: "enfileirado", id: String((data as Json).id), chave };
  } catch {
    return { estado: "falhou", codigo: "FILA_INDISPONIVEL" };
  }
}

/**
 * Depois da autenticação (rd-station-readonly.ts): valida, persiste e responde. Nunca espera o
 * processamento da negociação.
 */
export async function receberEventoWebhookRd(request: Request, env: Env, payload: unknown, ctx?: BackgroundContext, deps: { db?: Db; logger?: Logger } = {}): Promise<Response> {
  const inicio = Date.now();
  const log = (deps.logger ?? requestLogger(request)).child({ action: "rd.webhook.receive", provider: "rd_station", actorType: "system" });
  const valido = validarEventoWebhookRd(payload);
  if (!valido.ok) {
    log.warn("Webhook do RD recusado: evento inválido", { eventCode: "RD_WEBHOOK_REJECTED", statusCode: 400, reason: valido.motivo, durationMs: Date.now() - inicio });
    return json({ erro: "Evento inválido." }, 400);
  }
  const e = valido.evento;
  const refs = { rdEvent: e.evento, dealRef: e.dealId, transactionRef: e.transacao };
  log.info("Webhook do RD recebido", { eventCode: "RD_WEBHOOK_RECEIVED", ...refs });

  let r: ResultadoEnfileirar;
  try { r = await enfileirarEventoRd(deps.db ?? createServiceSupabaseClient(env), e); }
  catch { r = { estado: "falhou", codigo: "FILA_INDISPONIVEL" }; }

  if (r.estado === "falhou") {
    // Sem o evento salvo, NÃO responder sucesso: o RD reenvia e nada se perde.
    log.error("Webhook do RD não registrado: fila indisponível", { eventCode: "RD_WEBHOOK_REJECTED", statusCode: 503, reason: r.codigo, ...refs, durationMs: Date.now() - inicio });
    return json({ erro: "Não foi possível registrar o evento agora. Tente novamente." }, 503);
  }
  if (r.estado === "duplicado") {
    log.info("Webhook do RD repetido: evento já registrado", { eventCode: "RD_WEBHOOK_DUPLICATE", statusCode: 200, ...refs, durationMs: Date.now() - inicio });
    return json({ ok: true, recebido: true, duplicado: true }, 200);
  }
  log.info("Webhook do RD registrado na fila", { eventCode: "RD_WEBHOOK_QUEUED", statusCode: 202, jobId: r.id, ...refs, durationMs: Date.now() - inicio });
  agendarProcessamentoFila(env, ctx, { orcamentoMs: ORCAMENTO_APOS_WEBHOOK_MS, origem: "webhook", requestId: getRequestId(request) });
  return json({ ok: true, recebido: true, processamento: "fila" }, 202);
}

// ------------------------------------------------------------------ processamento

export type JobFila = { id: string; grupo: string | null; payload: Json; tentativas: number; max_tentativas: number; created_at: string };
export type ResultadoJob = { resultado: string; vendaId: string | null; motivo: string | null };
export type ContextoLote = {
  env: Env;
  db: Db;
  /** Configuração da importação: uma leitura por drenagem. */
  config: () => Promise<ConfigCrm>;
  /**
   * Índice de duplicidade para a negociação. Já importada (o caso comum): só a venda dela, O(1).
   * Nova: o índice completo (todas as vendas e clientes, para achar o mesmo telefone), carregado no
   * máximo UMA vez por drenagem. Antes, o índice completo era relido a cada evento.
   */
  indicePara: (dealId: string) => Promise<IndiceDedupe>;
  lerDeal: (id: string) => Promise<Json | null>;
  contatos?: LerContatos;
};
export type ProcessarJob = (job: JobFila, contexto: ContextoLote) => Promise<ResultadoJob>;

export function classificarErro(erro: unknown): { codigo: string; retentavel: boolean } {
  if (erro instanceof ErroFilaRd) return { codigo: erro.codigo, retentavel: erro.retentavel };
  const mensagem = erro instanceof Error ? erro.message : "";
  // Erro do banco (PostgrestError) ou da rede até ele: transitório.
  if (!(erro instanceof Error) && erro && typeof erro === "object" && "code" in erro) return { codigo: "SUPABASE_INDISPONIVEL", retentavel: true };
  const codigo = /^[A-Z][A-Z0-9_]{2,60}$/.test(mensagem) ? mensagem : "FALHA_INESPERADA";
  // Todo o resto (429, 5xx, timeout, rede, token, banco, falha desconhecida) é retentado com limite.
  return { codigo, retentavel: !NAO_RETENTAVEIS.has(codigo) };
}

/** 30 s, 2 min, 8 min, 30 min (teto), com ±10% para não sincronizar retentativas. */
export function atrasoRetentativaMs(tentativa: number, aleatorio: () => number = Math.random) {
  const base = Math.min(30 * 60_000, 30_000 * 4 ** Math.max(0, tentativa - 1));
  return Math.round(base * (0.9 + aleatorio() * 0.2));
}

/** O job desiste depois de `ms`; a promessa abandonada não segura a drenagem nem a resposta. */
export function comPrazo<T>(tarefa: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => { timer = setTimeout(() => rejeitar(new ErroFilaRd("JOB_TIMEOUT", true)), ms); });
  return Promise.race([tarefa, limite]).finally(() => clearTimeout(timer));
}

async function lerDealRdV2(env: Env, id: string): Promise<Json | null> {
  const r = await rdGet(env, `/deals/${encodeURIComponent(id)}`);
  const d = objectValue(r.data);
  return stringValue(d.id) ? d : null;
}

/**
 * Leitura da negociação atual no RD. Negociação que não existe mais (404/410) segue com os dados do
 * evento, como antes. Falha transitória: o job é retentado; na ÚLTIMA tentativa usa os dados do
 * evento (comportamento anterior) para não perder a negociação.
 */
export async function lerDealParaFila(ler: (id: string) => Promise<Json | null>, id: string, ultimaTentativa: boolean): Promise<Json | null> {
  try {
    return await ler(id);
  } catch (erro) {
    const codigo = erro instanceof Error ? erro.message : "";
    if (/^RD_HTTP_(404|410)$/.test(codigo) || ultimaTentativa) return null;
    throw erro;
  }
}

/** Sem a leitura do RD, um evento mais antigo que o snapshot já gravado não sobrescreve nada. */
async function eventoObsoleto(db: Db, dealId: string, documento: Json) {
  const doEvento = Date.parse(stringValue(documento.updated_at));
  if (!Number.isFinite(doEvento)) return false;
  const { data } = await db.from("novas_vendas").select("rd_updated_at").eq("rd_station_id", dealId).maybeSingle();
  const gravado = Date.parse(stringValue((data as Json | null)?.rd_updated_at));
  return Number.isFinite(gravado) && gravado > doEvento;
}

/** Processamento de UM evento: o mesmo fluxo do webhook antigo, fora da requisição. Só GET no RD. */
export const processarJobRd: ProcessarJob = async (job, contexto) => {
  const p = objectValue(job.payload);
  const evento = stringValue(p.evento);
  const dealId = stringValue(p.deal_id) || stringValue(job.grupo);
  const webhook = objectValue(p.webhook);
  const documento = objectValue(webhook.document);
  const transacao = stringValue(p.transaction_uuid) || null;
  if (!EVENTO_RE.test(evento) || !ID_RE.test(dealId) || stringValue(documento.id) !== dealId) throw new ErroFilaRd("PAYLOAD_INVALIDO", false);
  const { env, db } = contexto;
  // Nunca atualizar cadastros locais originados de Vendas ou Inadimplentes.
  // A checagem é feita também em exclusões (quando o webhook pode não trazer o funil).
  const pipelineEvento = stringValue(documento.pipeline_id)
    || stringValue(objectValue(documento.pipeline).id)
    || stringValue(objectValue(documento.deal_pipeline).id);
  if (funilRdProibido(pipelineEvento)) {
    return { resultado: "ignorada", vendaId: null, motivo: "Funil excluído da sincronização." };
  }
  if (evento === "crm_deal_deleted") {
    const { data: vendaLocal, error: erroLocal } = await db.from("novas_vendas")
      .select("rd_pipeline_id").eq("rd_station_id", dealId).maybeSingle();
    if (erroLocal) throw new ErroFilaRd("SUPABASE_INDISPONIVEL", true);
    if (funilRdProibido(stringValue((vendaLocal as Json | null)?.rd_pipeline_id))) {
      return { resultado: "ignorada", vendaId: null, motivo: "Funil excluído da sincronização." };
    }
  }

  let snapshot: RdDealSnapshot | null = null;
  let resultado: ResultadoJob;
  if (evento === "crm_deal_deleted") {
    const agora = new Date().toISOString();
    const { error } = await db.from("novas_vendas").update({ rd_status: "deleted", rd_excluido_em: agora, rd_snapshot: documento, payload_original: documento, sincronizado_rd_em: agora }).eq("rd_station_id", dealId);
    if (error) throw new ErroFilaRd("SUPABASE_INDISPONIVEL", true);
    resultado = { resultado: "excluida_no_rd", vendaId: null, motivo: null };
  } else {
    const v2 = await lerDealParaFila(contexto.lerDeal, dealId, job.tentativas >= job.max_tentativas);
    if (!v2 && await eventoObsoleto(db, dealId, documento)) {
      return { resultado: "obsoleto", vendaId: null, motivo: "Evento mais antigo que o snapshot já gravado; nada foi alterado." };
    }
    const [config, indice] = await Promise.all([contexto.config(), contexto.indicePara(dealId)]);
    const r = await importarDoWebhook(env, db, documento, transacao, { indice, config, lerDeal: async () => v2, ...(contexto.contatos ? { contatos: contexto.contatos } : {}) });
    snapshot = r?.snapshot ?? null;
    resultado = r ? { resultado: r.item.resultado, vendaId: r.item.nova_venda_id, motivo: r.item.motivo } : { resultado: "sem_negociacao", vendaId: null, motivo: null };
  }

  // Registro bruto do evento (mesmo contrato de antes; UNIQUE por transaction_uuid).
  const { error: erroEntrada } = await db.from("crm_vendas_entrada").insert({
    provedor: "rd_station", external_deal_id: dealId, transaction_uuid: transacao, event_name: evento,
    cliente_nome: snapshot?.nomeOriginal ?? null, cliente_cpf: snapshot?.cpfOriginal ?? null, cliente_email: snapshot?.emailOriginal ?? null,
    cliente_telefone: snapshot?.telefoneOriginal ?? null, campanha: snapshot?.campanhaOriginal ?? null, origem: snapshot?.origemOriginal ?? null,
    vendedor: snapshot?.vendedoraOriginal ?? null, valor_contrato: snapshot?.valorOriginal ?? null,
    modalidade: snapshot?.tipoVendaOriginal ?? null, payload: webhook,
    status: statusEntradaWebhook(["criada", "atualizada", "ignorada", "erro"].includes(resultado.resultado) ? resultado.resultado : null),
  });
  if (erroEntrada && (erroEntrada as { code?: string }).code !== "23505") {
    createLogger({ action: "rd.webhook.job", provider: "rd_station" }).warn("Evento processado, mas o registro bruto não foi gravado", { eventCode: "RD_JOB_RAW_EVENT_NOT_SAVED", jobId: job.id, dealRef: dealId });
  }
  await registrarEvento(db, { eventId: transacao, eventType: evento, referencia: dealId, payload: webhook, status: "processado" });
  return resultado;
};

function contextoDoLote(env: Env, db: Db, deps: { lerDeal?: (id: string) => Promise<Json | null>; contatos?: LerContatos }): ContextoLote {
  let config: Promise<ConfigCrm> | null = null;
  let completo: Promise<IndiceDedupe> | null = null;
  return {
    env, db,
    lerDeal: deps.lerDeal ?? ((id) => lerDealRdV2(env, id)),
    contatos: deps.contatos,
    config: () => (config ??= configDaFuncao<ConfigCrm>(env, "rd_station", "importacao", { db }).catch((erro) => { config = null; throw erro; })),
    indicePara: async (dealId) => {
      // Já carregado nesta rodada: contém todas as vendas (e as criadas agora, atualizadas em memória).
      if (completo) return completo;
      const daNegociacao = await carregarIndiceDaNegociacao(db, dealId);
      if (daNegociacao) return daNegociacao;
      return (completo ??= carregarIndice(db).catch((erro) => { completo = null; throw erro; }));
    },
  };
}

/** Atualização cercada: só vale se o job ainda é desta execução (estado + tentativa). */
async function atualizarJob(db: Db, job: JobFila, patch: Json): Promise<boolean> {
  try {
    const { data, error } = await db.from("integracao_fila").update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", job.id).eq("estado", "processando").eq("tentativas", job.tentativas).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/** Eventos anteriores da mesma negociação ainda na fila: cobertos pelo que acabou de ser processado. */
async function superarAnteriores(db: Db, job: JobFila): Promise<number> {
  if (!job.grupo) return 0;
  const agora = new Date().toISOString();
  try {
    const { data } = await db.from("integracao_fila")
      .update({ estado: "cancelada", ultimo_erro: "SUPERADO_POR_EVENTO_MAIS_RECENTE", concluida_em: agora, updated_at: agora })
      .eq("provedor", PROVEDOR_FILA).eq("operacao", OPERACAO_FILA).eq("grupo", job.grupo).eq("estado", "pendente")
      .lte("created_at", job.created_at).neq("id", job.id).select("id");
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

export type ResumoDrenagem = {
  executada: boolean;
  motivo?: string;
  concluidos: number;
  superados: number;
  retentativas: number;
  falhas: number;
  devolvidos: number;
  interrompidaPor: string | null;
  duracaoMs: number;
};

/**
 * Consome a fila até esvaziar ou acabar o orçamento. Uma drenagem por vez (trava no banco); cada job
 * tem prazo próprio; 429/timeout do RD encerram a rodada (o resto volta para a fila sem gastar tentativa).
 */
export async function drenarFilaRd(env: Env, opcoes: { orcamentoMs: number; origem: "webhook" | "agendada"; requestId?: string },
  deps: { db?: Db; processar?: ProcessarJob; relogio?: () => number; prazoJobMs?: number; lote?: number; lerDeal?: (id: string) => Promise<Json | null>; contatos?: LerContatos; logger?: Logger } = {}): Promise<ResumoDrenagem> {
  const relogio = deps.relogio ?? Date.now;
  const inicio = relogio();
  const prazo = inicio + opcoes.orcamentoMs;
  const resumo: ResumoDrenagem = { executada: false, concluidos: 0, superados: 0, retentativas: 0, falhas: 0, devolvidos: 0, interrompidaPor: null, duracaoMs: 0 };
  const log = (deps.logger ?? createLogger({ requestId: opcoes.requestId })).child({ action: "rd.webhook.job", provider: "rd_station", actorType: "system", origin: opcoes.origem });
  let db: Db;
  try { db = deps.db ?? createServiceSupabaseClient(env); } catch { return { ...resumo, motivo: "banco_nao_configurado" }; }

  const { data: trava, error: erroTrava } = await db.rpc("integracao_tentar_trava", { p_nome: TRAVA_FILA, p_segundos: TRAVA_SEGUNDOS });
  // PostgREST pode resolver com { data: null, error: ... } ou sem valor.
  // Só true significa aquisição confirmada; não criar drenagem concorrente.
  if (erroTrava || (trava !== true && trava !== false)) {
    log.error("Não foi possível confirmar a trava do webhook RD", { eventCode: "RD_WEBHOOK_LOCK_FAILED" });
    return { ...resumo, motivo: "trava_indisponivel", duracaoMs: relogio() - inicio };
  }
  if (trava === false) return { ...resumo, motivo: "outra_drenagem_em_andamento", duracaoMs: relogio() - inicio };
  resumo.executada = true;

  const processar = deps.processar ?? processarJobRd;
  const contexto = contextoDoLote(env, db, deps);
  const prazoJob = deps.prazoJobMs ?? PRAZO_JOB_MS;

  const devolver = async (jobs: JobFila[]) => {
    // Reivindicados e não iniciados: voltam já, sem contar a tentativa.
    for (const job of jobs) {
      if (await atualizarJob(db, job, { estado: "pendente", tentativas: job.tentativas - 1, proxima_tentativa_em: new Date().toISOString() })) resumo.devolvidos++;
    }
  };

  const executar = async (job: JobFila) => {
    const p = objectValue(job.payload);
    const refs = { jobId: job.id, dealRef: job.grupo, transactionRef: stringValue(p.transaction_uuid) || null, rdEvent: stringValue(p.evento) || null, attempt: job.tentativas };
    const t0 = relogio();
    log.info("Job do webhook RD iniciado", { eventCode: "RD_JOB_STARTED", ...refs });
    try {
      // Tentativas gastas por execuções que morreram (lease vencido): não processa de novo.
      if (job.tentativas > job.max_tentativas) throw new ErroFilaRd("TENTATIVAS_ESGOTADAS", false);
      const r = await comPrazo(processar(job, contexto), prazoJob);
      const superados = await superarAnteriores(db, job);
      const ok = await atualizarJob(db, job, { estado: "concluida", ultimo_erro: null, concluida_em: new Date().toISOString() });
      resumo.concluidos++;
      resumo.superados += superados;
      log.info("Job do webhook RD concluído", { eventCode: "RD_JOB_COMPLETED", ...refs, result: r.resultado, superseded: superados, ownershipLost: !ok, durationMs: relogio() - t0 });
    } catch (erro) {
      const { codigo, retentavel } = classificarErro(erro);
      if (retentavel && job.tentativas < job.max_tentativas) {
        const atraso = atrasoRetentativaMs(job.tentativas);
        await atualizarJob(db, job, { estado: "pendente", ultimo_erro: codigo, proxima_tentativa_em: new Date(Date.now() + atraso).toISOString() });
        resumo.retentativas++;
        log.warn("Job do webhook RD reagendado", { eventCode: "RD_JOB_RETRY", ...refs, code: codigo, nextRetryInMs: atraso, durationMs: relogio() - t0 });
        if (INTERROMPEM_DRENAGEM.has(codigo)) resumo.interrompidaPor = codigo;
        return;
      }
      await atualizarJob(db, job, { estado: "erro", ultimo_erro: codigo, concluida_em: new Date().toISOString() });
      resumo.falhas++;
      log.error("Job do webhook RD falhou definitivamente", { eventCode: "RD_JOB_FAILED", ...refs, code: codigo, retryable: retentavel, durationMs: relogio() - t0 });
      // Dead-letter visível: pendência no Dev Console (reprocessar relê a negociação e nunca duplica).
      if (job.grupo) {
        await registrarPendencia(db, {
          tipo: "negociacao_com_erro", externalId: job.grupo, origem: "webhook",
          motivo: `Evento do webhook do RD não processado após ${job.tentativas} tentativa(s) (${codigo}).`,
          acao: "Reprocessar a negociação (relê no RD; não duplica venda).", dados: { codigo, job_id: job.id },
        }).catch(() => undefined);
      }
      await registrarEvento(db, { eventId: stringValue(p.transaction_uuid) || null, eventType: stringValue(p.evento) || "crm_deal_unknown", referencia: job.grupo, payload: objectValue(p.webhook), status: "erro", erro: codigo }).catch(() => undefined);
    }
  };

  try {
    while (relogio() < prazo && !resumo.interrompidaPor) {
      const { data, error } = await db.rpc("integracao_fila_rd_reivindicar", { p_limite: deps.lote ?? LOTE_FILA, p_lease_segundos: LEASE_SEGUNDOS });
      if (error) {
        log.error("Não foi possível reivindicar jobs do webhook RD", { eventCode: "RD_JOB_CLAIM_FAILED" });
        resumo.interrompidaPor = "REIVINDICAR_FALHOU";
        break;
      }
      const jobs = ((data ?? []) as JobFila[]);
      if (!jobs.length) break;
      for (let i = 0; i < jobs.length; i++) {
        if (relogio() >= prazo || resumo.interrompidaPor) { await devolver(jobs.slice(i)); break; }
        await executar(jobs[i]);
      }
    }
  } finally {
    try {
      const { error } = await db.rpc("integracao_liberar_trava", { p_nome: TRAVA_FILA });
      if (error) log.error("Não foi possível liberar trava do webhook RD", { eventCode: "RD_WEBHOOK_LOCK_RELEASE_FAILED" });
    } catch {
      // A trava possui TTL, mas uma falha deve constar nos logs.
      log.error("Falha de rede ao liberar trava do webhook RD", { eventCode: "RD_WEBHOOK_LOCK_RELEASE_FAILED" });
    }
  }
  resumo.duracaoMs = relogio() - inicio;
  return resumo;
}

// Uma drenagem por instância: rajadas de webhooks não abrem uma drenagem por evento.
let drenagemLocal: Promise<unknown> | null = null;

/**
 * Agenda uma drenagem curta em segundo plano (waitUntil). Sem contexto, não processa na requisição:
 * o pg_cron (a cada minuto, migration_125) consome a fila.
 */
export function agendarProcessamentoFila(env: Env, ctx: BackgroundContext | undefined, opcoes: { orcamentoMs: number; origem: "webhook" | "agendada"; requestId?: string }): boolean {
  if (typeof ctx?.waitUntil !== "function" || drenagemLocal) return false;
  const tarefa = drenarFilaRd(env, opcoes).catch(() => undefined).finally(() => { drenagemLocal = null; });
  drenagemLocal = tarefa;
  ctx.waitUntil(tarefa);
  return true;
}
