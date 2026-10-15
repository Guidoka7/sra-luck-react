/**
 * Webhook do RD com fila durável (migration_125, worker/rd-webhook-fila.ts).
 * A reivindicação do banco é reproduzida aqui com a mesma regra da RPC (um job por negociação,
 * o mais novo, lease, backoff); a RPC em si é validada em supabase/tests/rd_webhook_fila_125.sql.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { limparCacheConfig } from "./integracoes-registro";
import type { Logger } from "./logger";
import type { Env } from "./supabase";

const SEGREDO = "segredo-webhook-rd-teste-0123456789abcdef";
const atual = vi.hoisted(() => ({ db: null as unknown, falharCliente: false }));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => {
    if (atual.falharCliente) throw new Error("Supabase do Worker não está configurado.");
    return atual.db;
  },
}));
vi.mock("./integrations-credenciais", () => {
  const valor = async (_e: unknown, _p: string, chave: string) => chave === "webhook_secret" ? "segredo-webhook-rd-teste-0123456789abcdef" : chave === "access_token" ? "token-rd-teste" : null;
  return { obterCredencial: vi.fn(valor), obterCredencialParaValidacao: vi.fn(valor), salvarCredencialInterna: vi.fn(async () => undefined) };
});

import { rdGet, rdStationReadonlyApi } from "./rd-station-readonly";
import {
  agendarProcessamentoFila, atrasoRetentativaMs, classificarErro, drenarFilaRd, ErroFilaRd, processarJobRd, receberEventoWebhookRd,
  validarEventoWebhookRd, type JobFila, type ProcessarJob,
} from "./rd-webhook-fila";

type Linha = Record<string, any>;
const env = { SUPABASE_URL: "https://banco.teste", SUPABASE_SERVICE_ROLE_KEY: "service" } as Env;
const FUNIL = "a".repeat(24), ETAPA = "b".repeat(24);

/** Mesma regra da RPC integracao_fila_rd_reivindicar (migration_125). */
function reivindicar(linhas: Linha[], args: { p_limite: number; p_lease_segundos: number }) {
  const agora = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const doRd = linhas.filter((l) => l.provedor === "rd_station" && l.operacao === "webhook_negociacao");
  for (const l of doRd) if (l.estado === "processando" && Date.parse(l.proxima_tentativa_em) < agora) Object.assign(l, { estado: "pendente", proxima_tentativa_em: iso(agora), ultimo_erro: "LEASE_EXPIRADO" });
  const ocupados = new Set(doRd.filter((l) => l.estado === "processando").map((l) => l.grupo));
  const maisNovo = new Map<string, Linha>();
  for (const l of doRd) {
    if (l.estado !== "pendente" || Date.parse(l.proxima_tentativa_em) > agora || !l.grupo || ocupados.has(l.grupo)) continue;
    const m = maisNovo.get(l.grupo);
    if (!m || l.created_at > m.created_at || (l.created_at === m.created_at && l.id > m.id)) maisNovo.set(l.grupo, l);
  }
  const escolhidos = [...maisNovo.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, args.p_limite);
  for (const l of escolhidos) Object.assign(l, { estado: "processando", tentativas: l.tentativas + 1, proxima_tentativa_em: iso(agora + args.p_lease_segundos * 1000) });
  return escolhidos.map((l) => ({ ...l }));
}

function filaFalsa(inicial: Record<string, Linha[]> = {}, opcoes: { travaSempreLivre?: boolean; reivindicacao?: () => Promise<void> } = {}) {
  const banco = bancoFalso(inicial);
  const travas = new Map<string, number>();
  const pendencias: Linha[] = [];
  const rpc = async (nome: string, args: Linha) => {
    if (nome === "integracao_tentar_trava") {
      if (opcoes.travaSempreLivre) return { data: true, error: null };
      if ((travas.get(args.p_nome) ?? 0) > Date.now()) return { data: false, error: null };
      travas.set(args.p_nome, Date.now() + args.p_segundos * 1000);
      return { data: true, error: null };
    }
    if (nome === "integracao_liberar_trava") { travas.delete(args.p_nome); return { data: null, error: null }; }
    if (nome === "integracao_fila_rd_reivindicar") {
      await opcoes.reivindicacao?.();
      return { data: reivindicar(banco.tabela("integracao_fila"), args as never), error: null };
    }
    if (nome === "integracao_registrar_pendencia") { pendencias.push(args); return { data: null, error: null }; }
    return { data: null, error: null };
  };
  const db = { from: (banco.db as any).from, rpc } as any;
  atual.db = db;
  return { db, tabela: banco.tabela, pendencias, travas };
}

function loggerFalso() {
  const linhas: { nivel: string; mensagem: string; ctx: Linha }[] = [];
  const criar = (base: Linha): Logger => {
    const escrever = (nivel: string) => (mensagem: string, ctx: Linha = {}) => { linhas.push({ nivel, mensagem, ctx: { ...base, ...ctx } }); };
    return { child: (b) => criar({ ...base, ...b }), info: escrever("info"), warn: escrever("warn"), error: escrever("error"), fatal: escrever("fatal") };
  };
  return { logger: criar({}), linhas, codigos: () => linhas.map((l) => l.ctx.eventCode).filter(Boolean) };
}

const documento = (id: string, extra: Linha = {}) => ({
  id, name: `Negociação ${id}`, deal_pipeline: { id: FUNIL }, deal_stage: { id: ETAPA }, contacts: [{ id: `ct${id}` }], updated_at: "2026-10-01T12:00:00.000Z", ...extra,
});
const evento = (id: string, transacao: string, extra: Linha = {}, nome = "crm_deal_updated") => ({ event_name: nome, transaction_uuid: transacao, document: documento(id, extra) });

function requisicao(corpo: unknown, cabecalhos: Record<string, string> = { "x-sra-luck-rd-key": SEGREDO }) {
  const body = typeof corpo === "string" ? corpo : JSON.stringify(corpo);
  return new Request("https://app.teste/api/integrations/rd-station/webhook", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos }, body });
}

/** Tudo o que foi para segundo plano em um teste termina antes do próximo (drenagem é por instância). */
const emSegundoPlano: Promise<unknown>[] = [];
const contexto = () => {
  const promessas: Promise<unknown>[] = [];
  return { promessas, ctx: { waitUntil: vi.fn((p: Promise<unknown>) => { promessas.push(p); emSegundoPlano.push(p); }) } };
};

/** Gate para segurar a drenagem em segundo plano e provar que a resposta não espera por ela. */
function portao() {
  let abrir!: () => void;
  const aberto = new Promise<void>((r) => { abrir = r; });
  return { aberto, abrir };
}

beforeEach(() => {
  atual.falharCliente = false;
  limparCacheConfig();
  // Nenhum teste fala com o RD de verdade: sem stub próprio, a chamada falha na hora (erro de rede).
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("rede bloqueada no teste"); }));
});
afterEach(async () => {
  await Promise.allSettled(emSegundoPlano.splice(0));
  vi.unstubAllGlobals();
});

describe("recepção do webhook (antes do 2xx o evento já está salvo)", () => {
  it("1. webhook válido responde 202 rápido e não espera o processamento da negociação", async () => {
    const g = portao();
    const { tabela } = filaFalsa({}, { reivindicacao: () => g.aberto });
    const { ctx, promessas } = contexto();
    const inicio = performance.now();
    const resposta = await rdStationReadonlyApi(requisicao(evento("D1", "tx-1")), env, ctx);
    const duracao = performance.now() - inicio;
    expect(resposta?.status).toBe(202);
    expect(await resposta?.json()).toMatchObject({ ok: true, recebido: true, processamento: "fila" });
    expect(duracao).toBeLessThan(1000);
    // Persistido ANTES da resposta, com o payload completo para o processador.
    const fila = tabela("integracao_fila");
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ provedor: "rd_station", operacao: "webhook_negociacao", grupo: "D1", estado: "pendente", max_tentativas: 6 });
    expect(fila[0].payload).toMatchObject({ evento: "crm_deal_updated", deal_id: "D1", transaction_uuid: "tx-1", webhook: { event_name: "crm_deal_updated" } });
    // O processamento foi entregue ao waitUntil e ainda está parado no portão: a resposta não esperou.
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
    let terminou = false;
    void promessas[0].then(() => { terminou = true; });
    await new Promise((r) => setTimeout(r, 20));
    expect(terminou).toBe(false);
    g.abrir();
    await Promise.all(promessas);
  });

  it("2. webhook sem segredo, com segredo errado ou com segredo na URL responde 401 e nada é gravado", async () => {
    const { tabela } = filaFalsa();
    const { ctx } = contexto();
    expect((await rdStationReadonlyApi(requisicao(evento("D1", "tx-1"), {}), env, ctx))?.status).toBe(401);
    expect((await rdStationReadonlyApi(requisicao(evento("D1", "tx-1"), { "x-sra-luck-rd-key": "x".repeat(SEGREDO.length) }), env, ctx))?.status).toBe(401);
    expect((await rdStationReadonlyApi(requisicao(evento("D1", "tx-1"), { "x-rd-webhook-key": "curto" }), env, ctx))?.status).toBe(401);
    const naUrl = new Request(`https://app.teste/api/integrations/rd-station/webhook?key=${SEGREDO}`, { method: "POST", body: JSON.stringify(evento("D1", "tx-1")) });
    expect((await rdStationReadonlyApi(naUrl, env, ctx))?.status).toBe(401);
    // Cabeçalho alternativo continua aceito (compatibilidade).
    expect((await rdStationReadonlyApi(requisicao(evento("D2", "tx-2"), { "x-rd-webhook-key": SEGREDO }), env, ctx))?.status).toBe(202);
    expect(tabela("integracao_fila").map((l) => l.grupo)).toEqual(["D2"]);
  });

  it("3. payload inválido responde 400 e não vira job", async () => {
    const { tabela } = filaFalsa();
    const { ctx } = contexto();
    for (const corpo of ["{não é json", "[]", { event_name: "crm_deal_updated" }, { event_name: "crm_deal_updated", document: { name: "sem id" } },
      { event_name: "contact_updated", document: { id: "C1" } }, { event_name: "crm_deal_updated", document: { id: "../../etc" } }]) {
      const r = await rdStationReadonlyApi(requisicao(corpo), env, ctx);
      expect(r?.status).toBe(400);
    }
    expect(tabela("integracao_fila")).toHaveLength(0);
    expect(ctx.waitUntil).not.toHaveBeenCalled();
    expect(validarEventoWebhookRd({ event_name: "crm_deal_deleted", document: { id: 123 } })).toMatchObject({ ok: true, evento: { dealId: "123" } });
  });

  it("4. webhook duplicado não cria processamento duplicado", async () => {
    const { tabela } = filaFalsa({}, { travaSempreLivre: true });
    const { ctx } = contexto();
    const primeiro = await rdStationReadonlyApi(requisicao(evento("D1", "tx-1")), env, ctx);
    const segundo = await rdStationReadonlyApi(requisicao(evento("D1", "tx-1")), env, ctx);
    expect(primeiro?.status).toBe(202);
    expect(segundo?.status).toBe(200);
    expect(await segundo?.json()).toMatchObject({ ok: true, duplicado: true });
    expect(tabela("integracao_fila")).toHaveLength(1);
    // Só o evento novo aciona o processador; o repetido não abre outra rodada.
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
  });

  it("11. falha ao gravar o job NÃO responde sucesso (503) e o RD reenvia depois", async () => {
    const { db } = filaFalsa();
    const { ctx } = contexto();
    const quebrado = { ...db, from: (t: string) => t === "integracao_fila"
      ? { insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: "57014", message: "statement timeout" } }) }) }) }
      : db.from(t) };
    atual.db = quebrado;
    const { logger, codigos } = loggerFalso();
    const r = await receberEventoWebhookRd(requisicao(evento("D1", "tx-1")), env, evento("D1", "tx-1"), ctx, { db: quebrado, logger });
    expect(r.status).toBe(503);
    expect(await r.json()).not.toHaveProperty("ok");
    expect(codigos()).toEqual(["RD_WEBHOOK_RECEIVED", "RD_WEBHOOK_REJECTED"]);
    // Banco indisponível de vez (cliente não sobe): também 503, nunca 2xx.
    atual.falharCliente = true;
    expect((await rdStationReadonlyApi(requisicao(evento("D1", "tx-1")), env, ctx))?.status).toBe(503);
    expect(ctx.waitUntil).not.toHaveBeenCalled();
  });

  it("registra RD_WEBHOOK_RECEIVED/QUEUED/DUPLICATE sem segredo nem dados pessoais", async () => {
    filaFalsa();
    const { logger, linhas, codigos } = loggerFalso();
    const comPii = evento("D9", "tx-9", { contact_email: "maria@exemplo.com", cpf: "123.456.789-09", phone: "61 99999-0000" });
    await receberEventoWebhookRd(requisicao(comPii), env, comPii, undefined, { logger });
    await receberEventoWebhookRd(requisicao(comPii), env, comPii, undefined, { logger });
    expect(codigos()).toEqual(["RD_WEBHOOK_RECEIVED", "RD_WEBHOOK_QUEUED", "RD_WEBHOOK_RECEIVED", "RD_WEBHOOK_DUPLICATE"]);
    expect(linhas.find((l) => l.ctx.eventCode === "RD_WEBHOOK_QUEUED")?.ctx).toMatchObject({ statusCode: 202, transactionRef: "tx-9", dealRef: "D9" });
    const texto = JSON.stringify(linhas);
    for (const sensivel of [SEGREDO, "maria@exemplo.com", "123.456.789-09", "99999-0000"]) expect(texto).not.toContain(sensivel);
  });
});

describe("idempotência", () => {
  it("5. o mesmo transaction_uuid 20 vezes (e rajadas idênticas com outro transaction_uuid) viram um job e uma venda", async () => {
    const { db, tabela } = filaFalsa({}, { travaSempreLivre: true });
    tabela("integracoes_config").push({ provedor: "rd_station", funcao: "importacao", config: { todosFunis: true, status: "qualquer" }, versao: 1 });
    for (let i = 0; i < 20; i++) await receberEventoWebhookRd(requisicao(evento("D5", "tx-5")), env, evento("D5", "tx-5"), undefined, { db });
    // Rajada do RD: mesma versão, transaction_uuid diferente (68% das entregas em 25/09–01/10).
    for (let i = 0; i < 5; i++) await receberEventoWebhookRd(requisicao(evento("D5", `tx-rajada-${i}`)), env, evento("D5", `tx-rajada-${i}`), undefined, { db });
    expect(tabela("integracao_fila")).toHaveLength(1);
    // Nova versão (outro updated_at) é outro job; os dois da mesma negociação viram UM processamento.
    await receberEventoWebhookRd(requisicao(evento("D5", "tx-6", { updated_at: "2026-10-01T12:05:00.000Z" })), env, evento("D5", "tx-6", { updated_at: "2026-10-01T12:05:00.000Z" }), undefined, { db });
    expect(tabela("integracao_fila")).toHaveLength(2);

    const lidos: string[] = [];
    const lerDeal = async (id: string) => { lidos.push(id); return { id, name: `Negociação ${id}`, status: "won", pipeline_id: FUNIL, stage_id: ETAPA, contact_ids: [`ct${id}`], total_price: 9000, created_at: "2026-09-30T10:00:00Z", updated_at: "2026-10-01T12:05:00Z", custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Presencial" } }; };
    const contatos = async (ids: string[]) => ({ contatos: new Map(ids.map((id) => [id, { id, name: "Cliente Fila", phones: [{ phone: "61 98888-1111" }], emails: [] }])), falhas: new Set<string>() });
    const resumo = await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, lerDeal, contatos });
    expect(resumo).toMatchObject({ executada: true, concluidos: 1, superados: 1, falhas: 0 });
    expect(lidos).toEqual(["D5"]);
    expect(tabela("novas_vendas").filter((v) => v.rd_station_id === "D5")).toHaveLength(1);
    expect(tabela("integracao_fila").map((l) => l.estado).sort()).toEqual(["cancelada", "concluida"]);
    // Reprocessar a mesma negociação de novo não duplica a venda (rd_station_id UNIQUE).
    await receberEventoWebhookRd(requisicao(evento("D5", "tx-7", { updated_at: "2026-10-01T12:09:00.000Z" })), env, evento("D5", "tx-7", { updated_at: "2026-10-01T12:09:00.000Z" }), undefined, { db });
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, lerDeal, contatos });
    expect(tabela("novas_vendas").filter((v) => v.rd_station_id === "D5")).toHaveLength(1);
    expect(tabela("crm_vendas_entrada").map((l) => l.status)).toEqual(["convertido", "convertido"]);
    expect(tabela("crm_vendas_entrada").map((l) => l.modalidade)).toEqual(["presencial", "presencial"]);
    expect(tabela("novas_vendas")[0].tipo_venda).toBe("presencial");
  });
});

describe("retentativa e falha definitiva", () => {
  const job = (grupo: string, extra: Linha = {}) => ({
    id: `job-${grupo}`, provedor: "rd_station", operacao: "webhook_negociacao", grupo, chave_idempotencia: `k-${grupo}-${Math.random()}`, estado: "pendente", tentativas: 0, max_tentativas: 6,
    proxima_tentativa_em: new Date(Date.now() - 1000).toISOString(), created_at: new Date(Date.now() - 5000).toISOString(),
    payload: { evento: "crm_deal_updated", deal_id: grupo, transaction_uuid: `tx-${grupo}`, webhook: evento(grupo, `tx-${grupo}`) }, ...extra,
  });

  it("6. erro temporário (5xx/429/timeout do RD) reagenda com backoff e registra RD_JOB_RETRY", async () => {
    const { db, tabela } = filaFalsa({ integracao_fila: [job("T1"), job("T2")] });
    const { logger, linhas } = loggerFalso();
    const processar: ProcessarJob = async (j) => { throw new Error(j.grupo === "T1" ? "RD_HTTP_503" : "RD_HTTP_429"); };
    const antes = Date.now();
    const resumo = await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar, logger, lote: 1 });
    const [t1, t2] = tabela("integracao_fila");
    expect(t1).toMatchObject({ estado: "pendente", tentativas: 1, ultimo_erro: "RD_HTTP_503" });
    expect(Date.parse(t1.proxima_tentativa_em) - antes).toBeGreaterThanOrEqual(27_000);
    expect(t2).toMatchObject({ estado: "pendente", tentativas: 1, ultimo_erro: "RD_HTTP_429" });
    // 429 do RD encerra a rodada: o resto fica para depois, sem martelar o limite de 120/min.
    expect(resumo).toMatchObject({ retentativas: 2, falhas: 0, interrompidaPor: "RD_HTTP_429" });
    expect(linhas.filter((l) => l.ctx.eventCode === "RD_JOB_RETRY").map((l) => l.ctx.code)).toEqual(["RD_HTTP_503", "RD_HTTP_429"]);
    expect([1, 2, 3, 4, 5, 6].map((t) => atrasoRetentativaMs(t, () => 0.5))).toEqual([30_000, 120_000, 480_000, 1_800_000, 1_800_000, 1_800_000]);
    expect(classificarErro(new Error("RD_TIMEOUT"))).toEqual({ codigo: "RD_TIMEOUT", retentavel: true });
    expect(classificarErro({ code: "PGRST301", message: "x" })).toEqual({ codigo: "SUPABASE_INDISPONIVEL", retentavel: true });
  });

  it("7. erro permanente vai para erro na 1ª tentativa; temporário para no limite (sem retentativa infinita)", async () => {
    const { db, tabela, pendencias } = filaFalsa({ integracao_fila: [job("P1"), job("L1", { tentativas: 5 }), job("Z1", { estado: "processando", tentativas: 6, proxima_tentativa_em: new Date(Date.now() - 1).toISOString() })] });
    const { logger, codigos } = loggerFalso();
    const chamadas: string[] = [];
    const processar: ProcessarJob = async (j) => { chamadas.push(String(j.grupo)); throw j.grupo === "P1" ? new ErroFilaRd("PAYLOAD_INVALIDO", false) : new Error("RD_HTTP_502"); };
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar, logger });
    const porGrupo = Object.fromEntries(tabela("integracao_fila").map((l) => [l.grupo, l]));
    expect(porGrupo.P1).toMatchObject({ estado: "erro", tentativas: 1, ultimo_erro: "PAYLOAD_INVALIDO" });
    expect(porGrupo.L1).toMatchObject({ estado: "erro", tentativas: 6, ultimo_erro: "RD_HTTP_502" });
    // Execução que morreu na 6ª tentativa (lease vencido): não processa uma 7ª vez.
    expect(porGrupo.Z1).toMatchObject({ estado: "erro", tentativas: 7, ultimo_erro: "TENTATIVAS_ESGOTADAS" });
    expect(chamadas.sort()).toEqual(["L1", "P1"]);
    expect(codigos().filter((c) => c === "RD_JOB_FAILED")).toHaveLength(3);
    // Dead-letter visível no Dev Console, uma pendência por negociação.
    expect(pendencias.map((p) => [p.p_tipo, p.p_external_id]).sort()).toEqual([["negociacao_com_erro", "L1"], ["negociacao_com_erro", "P1"], ["negociacao_com_erro", "Z1"]]);
    // Nova rodada: nada volta a ser tentado.
    chamadas.length = 0;
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar });
    expect(chamadas).toEqual([]);
  });

  it("8. job travado não segura a drenagem: desiste no prazo, reagenda e devolve o resto sem gastar tentativa", async () => {
    const { db, tabela } = filaFalsa({ integracao_fila: [job("H1"), job("H2"), job("H3")] });
    const processar: ProcessarJob = () => new Promise(() => undefined); // RD/banco que nunca respondem
    const inicio = performance.now();
    const resumo = await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "webhook" }, { db, processar, prazoJobMs: 40 });
    expect(performance.now() - inicio).toBeLessThan(1_000);
    expect(resumo).toMatchObject({ retentativas: 1, interrompidaPor: "JOB_TIMEOUT", devolvidos: 2 });
    const fila = tabela("integracao_fila");
    expect(fila.filter((l) => l.ultimo_erro === "JOB_TIMEOUT")).toHaveLength(1);
    expect(fila.filter((l) => l.estado === "pendente" && l.tentativas === 0)).toHaveLength(2);
    expect(fila.some((l) => l.estado === "processando")).toBe(false);
  });
});

describe("concorrência", () => {
  it("12. dois processadores ao mesmo tempo: um processamento efetivo por job", async () => {
    const jobs = ["C1", "C2", "C3"].map((g, i) => ({ id: `job-${g}`, provedor: "rd_station", operacao: "webhook_negociacao", grupo: g, chave_idempotencia: `c-${g}`, estado: "pendente", tentativas: 0, max_tentativas: 6, proxima_tentativa_em: new Date(Date.now() - 1000).toISOString(), created_at: new Date(Date.now() - 9000 + i).toISOString(), payload: { evento: "crm_deal_updated", deal_id: g, webhook: evento(g, `tx-${g}`) } }));
    // Com a trava do banco (uma drenagem por vez).
    {
      const { db, tabela } = filaFalsa({ integracao_fila: jobs.map((j) => ({ ...j })) });
      const processados: string[] = [];
      const processar: ProcessarJob = async (j) => { processados.push(String(j.grupo)); await new Promise((r) => setTimeout(r, 15)); return { resultado: "atualizada", vendaId: null, motivo: null }; };
      const [a, b] = await Promise.all([1, 2].map(() => drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar })));
      expect([a.executada, b.executada].filter(Boolean)).toHaveLength(1);
      expect([a.motivo, b.motivo]).toContain("outra_drenagem_em_andamento");
      expect(processados.sort()).toEqual(["C1", "C2", "C3"]);
      expect(tabela("integracao_fila").every((l) => l.estado === "concluida")).toBe(true);
    }
    // Mesmo sem a trava (ex.: trava expirada com uma execução lenta viva): a reivindicação nunca entrega o mesmo job duas vezes.
    {
      const { db } = filaFalsa({ integracao_fila: jobs.map((j) => ({ ...j })) }, { travaSempreLivre: true });
      const processados: string[] = [];
      const processar: ProcessarJob = async (j) => { processados.push(String(j.grupo)); await new Promise((r) => setTimeout(r, 15)); return { resultado: "atualizada", vendaId: null, motivo: null }; };
      await Promise.all([1, 2, 3, 4].map(() => drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar, lote: 1 })));
      expect(processados.sort()).toEqual(["C1", "C2", "C3"]);
    }
  });

  it("quem perdeu o job (lease vencido e reivindicado por outro) não sobrescreve o resultado", async () => {
    const linha = { id: "job-1", provedor: "rd_station", operacao: "webhook_negociacao", grupo: "L9", chave_idempotencia: "l9", estado: "pendente", tentativas: 0, max_tentativas: 6, proxima_tentativa_em: new Date(Date.now() - 1000).toISOString(), created_at: new Date().toISOString(), payload: { evento: "crm_deal_updated", deal_id: "L9", webhook: evento("L9", "tx") } };
    const { db, tabela } = filaFalsa({ integracao_fila: [linha] }, { travaSempreLivre: true });
    const { logger, linhas } = loggerFalso();
    const processar: ProcessarJob = async () => {
      // Durante o processamento lento, o lease vence e outra execução reivindica o mesmo job.
      Object.assign(tabela("integracao_fila")[0], { estado: "processando", tentativas: 2 });
      return { resultado: "atualizada", vendaId: null, motivo: null };
    };
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, processar, logger });
    expect(tabela("integracao_fila")[0]).toMatchObject({ estado: "processando", tentativas: 2 });
    expect(linhas.find((l) => l.ctx.eventCode === "RD_JOB_COMPLETED")?.ctx.ownershipLost).toBe(true);
  });

  it("uma drenagem por instância: rajada de webhooks não abre uma rodada por evento", async () => {
    const g = portao();
    filaFalsa({}, { reivindicacao: () => g.aberto });
    const { ctx, promessas } = contexto();
    expect(agendarProcessamentoFila(env, ctx, { orcamentoMs: 1_000, origem: "webhook" })).toBe(true);
    expect(agendarProcessamentoFila(env, ctx, { orcamentoMs: 1_000, origem: "webhook" })).toBe(false);
    expect(agendarProcessamentoFila(env, undefined, { orcamentoMs: 1_000, origem: "webhook" })).toBe(false);
    g.abrir();
    await Promise.all(promessas);
    expect(agendarProcessamentoFila(env, ctx, { orcamentoMs: 1_000, origem: "webhook" })).toBe(true);
    await Promise.all(promessas);
  });
});

describe("prazo das chamadas ao RD (nenhuma conexão presa segura a função até 300 s)", () => {
  it("timeout na conexão ou no corpo vira RD_TIMEOUT; falha de rede vira RD_REDE_INDISPONIVEL; corpo cortado nunca vira página vazia", async () => {
    const prazo = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => { expect(init.signal).toBeInstanceOf(AbortSignal); throw prazo(); }));
    await expect(rdGet(env, "/deals?page[number]=1")).rejects.toThrow("RD_TIMEOUT");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => { throw prazo(); } })));
    await expect(rdGet(env, "/deals?page[number]=1")).rejects.toThrow("RD_TIMEOUT");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(rdGet(env, "/deals?page[number]=1")).rejects.toThrow("RD_REDE_INDISPONIVEL");
    // Corpo que não é JSON (ex.: erro HTML do RD) continua como antes: vira {} e o status decide.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>erro</html>", { status: 502 })));
    await expect(rdGet(env, "/deals?page[number]=1")).rejects.toThrow("RD_HTTP_502");
  });
});

describe("processamento real de um evento", () => {
  it("9. só faz GET no RD (somente leitura), inclusive token, negociação e contato", async () => {
    const { db, tabela } = filaFalsa({}, { travaSempreLivre: true });
    tabela("integracoes_config").push({ provedor: "rd_station", funcao: "importacao", config: { todosFunis: true, status: "qualquer" }, versao: 1 });
    const chamadas: { url: string; metodo: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url: String(url), metodo: String(init?.method ?? "GET").toUpperCase() });
      if (String(url).includes("/deals/")) return Response.json({ data: { id: "R1", name: "Negociação R1", status: "won", pipeline_id: FUNIL, stage_id: ETAPA, contact_ids: ["ctR1"], total_price: 7000, created_at: "2026-09-30T10:00:00Z", updated_at: "2026-10-01T12:00:00Z", custom_fields: {} } });
      if (String(url).includes("/contacts/")) return Response.json({ data: { id: "ctR1", name: "Rita Leitura", phones: [{ phone: "61 97777-2222" }], emails: [] } });
      return Response.json({ data: [] });
    }));
    await receberEventoWebhookRd(requisicao(evento("R1", "tx-r1")), env, evento("R1", "tx-r1"), undefined, { db });
    const resumo = await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db });
    expect(resumo).toMatchObject({ concluidos: 1, falhas: 0 });
    expect(tabela("novas_vendas")).toHaveLength(1);
    expect(chamadas.length).toBeGreaterThanOrEqual(2);
    expect(chamadas.every((c) => c.metodo === "GET" && c.url.startsWith("https://api.rd.services/crm/v2/"))).toBe(true);
    expect(chamadas.some((c) => /\/webhooks/.test(c.url))).toBe(false);
  });

  it("evento de exclusão marca a venda e evento mais antigo que o snapshot não sobrescreve (sem leitura do RD)", async () => {
    const { db, tabela } = filaFalsa({ novas_vendas: [{ id: "nv-1", rd_station_id: "X1", status: "aguardando_cadastro", rd_updated_at: "2026-10-02T00:00:00.000Z" }] }, { travaSempreLivre: true });
    const ctxLote = { env, db, config: async () => { throw new Error("não deve carregar"); }, indicePara: async () => { throw new Error("não deve carregar"); }, lerDeal: async () => null };
    const velho = { id: "j1", grupo: "X1", tentativas: 1, max_tentativas: 6, created_at: "", payload: { evento: "crm_deal_updated", deal_id: "X1", webhook: evento("X1", "tx-velho") } } as JobFila;
    expect(await processarJobRd(velho, ctxLote as never)).toMatchObject({ resultado: "obsoleto" });
    expect(tabela("novas_vendas")[0].rd_status).toBeUndefined();
    const exclusao = { ...velho, id: "j2", payload: { evento: "crm_deal_deleted", deal_id: "X1", webhook: evento("X1", "tx-del", {}, "crm_deal_deleted") } } as JobFila;
    expect(await processarJobRd(exclusao, ctxLote as never)).toMatchObject({ resultado: "excluida_no_rd" });
    expect(tabela("novas_vendas")[0]).toMatchObject({ rd_status: "deleted" });
    expect(tabela("novas_vendas")[0].rd_excluido_em).toBeTruthy();
  });

  it("negociação já importada não relê todas as vendas e clientes (O(1) por evento); nova lê o índice uma vez por rodada", async () => {
    const vendas = Array.from({ length: 300 }, (_, i) => ({ id: `nv-${i}`, rd_station_id: `OUTRA-${i}`, cliente_id: null, status: "aguardando_cadastro", telefone: `61 9${String(i).padStart(4, "0")}-0000` }));
    vendas.push({ id: "nv-existente", rd_station_id: "EX1", cliente_id: null, status: "aguardando_cadastro", telefone: "61 98888-0000" });
    const { db, tabela } = filaFalsa({ novas_vendas: vendas, clientes: [{ id: "cli-1", nome_completo: "Cliente", telefone: "61 97777-0000" }] }, { travaSempreLivre: true });
    tabela("integracoes_config").push({ provedor: "rd_station", funcao: "importacao", config: { todosFunis: true, status: "qualquer" }, versao: 1 });
    const leituras: string[] = [];
    const contado = { ...db, from: (t: string) => { leituras.push(t); return db.from(t); } };
    const deal = (id: string) => ({ id, name: `Negociação ${id}`, status: "won", pipeline_id: FUNIL, stage_id: ETAPA, contact_ids: [`ct${id}`], total_price: 1000, created_at: "2026-09-30T10:00:00Z", updated_at: "2026-10-01T12:00:00Z", custom_fields: {} });
    const telefones: Record<string, string> = { ctEX1: "61 96666-0001", ctNOVA1: "61 96666-0002", ctNOVA2: "61 96666-0003" };
    const contatos = async (ids: string[]) => ({ contatos: new Map(ids.map((id) => [id, { id, name: `Pessoa ${id}`, phones: [{ phone: telefones[id] }], emails: [] }])), falhas: new Set<string>() });
    for (const id of ["EX1"]) await receberEventoWebhookRd(requisicao(evento(id, `tx-${id}`)), env, evento(id, `tx-${id}`), undefined, { db });
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db: contado as never, lerDeal: async (id) => deal(id), contatos });
    expect(leituras).not.toContain("clientes");
    expect(tabela("novas_vendas").find((v) => v.rd_station_id === "EX1")?.rd_updated_at).toBe("2026-10-01T12:00:00Z");
    // Duas negociações novas na mesma rodada: o índice completo é lido uma vez só.
    leituras.length = 0;
    for (const id of ["NOVA1", "NOVA2"]) await receberEventoWebhookRd(requisicao(evento(id, `tx-${id}`)), env, evento(id, `tx-${id}`), undefined, { db });
    await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db: contado as never, lerDeal: async (id) => deal(id), contatos });
    expect(leituras.filter((t) => t === "clientes")).toHaveLength(1);
    expect(tabela("novas_vendas").filter((v) => ["NOVA1", "NOVA2"].includes(v.rd_station_id))).toHaveLength(2);
  });

  it("na última tentativa, RD indisponível não perde o evento: usa os dados do próprio evento", async () => {
    const { db, tabela } = filaFalsa({}, { travaSempreLivre: true });
    tabela("integracoes_config").push({ provedor: "rd_station", funcao: "importacao", config: { todosFunis: true, status: "qualquer" }, versao: 1 });
    const contatos = async (ids: string[]) => ({ contatos: new Map(ids.map((id) => [id, { id, name: "Última Tentativa", phones: [{ phone: "61 95555-3333" }], emails: [] }])), falhas: new Set<string>() });
    const lerDeal = async () => { throw new Error("RD_HTTP_503"); };
    tabela("integracao_fila").push({ id: "job-U1", provedor: "rd_station", operacao: "webhook_negociacao", grupo: "U1", chave_idempotencia: "u1", estado: "pendente", tentativas: 5, max_tentativas: 6, proxima_tentativa_em: new Date(Date.now() - 1).toISOString(), created_at: new Date().toISOString(), payload: { evento: "crm_deal_updated", deal_id: "U1", transaction_uuid: "tx-u1", webhook: { ...evento("U1", "tx-u1"), document: { ...evento("U1", "tx-u1").document, win: true } } } });
    const resumo = await drenarFilaRd(env, { orcamentoMs: 5_000, origem: "agendada" }, { db, lerDeal, contatos });
    expect(resumo).toMatchObject({ concluidos: 1, falhas: 0 });
    expect(tabela("novas_vendas").map((v) => v.rd_station_id)).toEqual(["U1"]);
  });
});


describe("trava do processamento de webhooks RD", () => {
  it("não inicia processamento quando a RPC não confirma aquisição", async () => {
    for (const error of [null, { code: "DB_UNAVAILABLE" }]) {
      const { db } = filaFalsa();
      const base = db.rpc.bind(db);
      db.rpc = async (name: string, args: Linha) => name === "integracao_tentar_trava"
        ? { data: null, error }
        : base(name, args);
      const log = loggerFalso();
      const r = await drenarFilaRd(env, { origem: "agendada", orcamentoMs: 5000 },
        { db, logger: log.logger });
      expect(r).toMatchObject({ executada: false, motivo: "trava_indisponivel" });
      expect(log.codigos()).toContain("RD_WEBHOOK_LOCK_FAILED");
    }
  });

  it("registra falha de liberação em vez de mascará-la", async () => {
    const { db } = filaFalsa();
    const base = db.rpc.bind(db);
    db.rpc = async (name: string, args: Linha) => name === "integracao_liberar_trava"
      ? { data: null, error: { code: "DB_UNAVAILABLE" } }
      : base(name, args);
    const log = loggerFalso();
    const r = await drenarFilaRd(env, { origem: "agendada", orcamentoMs: 5000 },
      { db, logger: log.logger });
    expect(r.executada).toBe(true);
    expect(log.codigos()).toContain("RD_WEBHOOK_LOCK_RELEASE_FAILED");
  });
});
