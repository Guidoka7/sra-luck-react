/**
 * SL-11 (auditoria de 06/11/2026): "Enviar agora para todas" (forcar=true) reenviava cobrança a todas
 * as inadimplentes a cada clique, e rodadas simultâneas duplicavam avisos. Aqui: cooldown por
 * cliente + parcela + tipo, chave de deduplicação no banco, trava do envio em massa e auditoria.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";

const estado = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("./supabase", () => ({ createServiceSupabaseClient: () => estado.db }));
vi.mock("./push-multicanal", () => ({
  enviarPushParaClienteTodosCanais: vi.fn(async () => ({ configurado: true, assinaturas: 1, enviadas: 1, falhas: 0, removidas: 0, erros: [] })),
}));
vi.mock("./session", async (original) => ({ ...(await original<object>()), verificarTokenAdmin: vi.fn(async (token: string | null) => (token === "sessao-admin" ? { adminId: "admin-1" } : null)) }));
vi.mock("./admin-auth", async (original) => ({
  ...(await original<object>()),
  buscarColaboradorAdminAtivo: vi.fn(async () => ({ id: "colab-1", auth_user_id: "admin-1", cargo: "administrativo", permissoes: [] })),
  temPermissaoAdmin: () => true,
}));

import {
  adminNotificacoes, chaveDedupeCobranca, executarAutomacaoNotificacoes, INTERVALO_MINIMO_ENVIO_MASSA_MIN, jaCobradaNoIntervalo, parcelasDaChave,
} from "./admin-notificacoes";
import { adicionarDiasCivil, hojeSaoPaulo } from "../src/lib/dataCivil";
import type { Env } from "./supabase";

type Linha = Record<string, any>;

const AGORA = new Date("2026-11-06T15:30:00.000Z");
const haHoras = (h: number) => new Date(AGORA.getTime() - h * 3_600_000).toISOString();
const VENCIDA = adicionarDiasCivil(hojeSaoPaulo(AGORA), -5);
const ENV = { CLIENTE_SESSION_SECRET: "segredo-sessao-teste-0123456789abcdef" } as Env;

const cliente = (id: string, nome: string) => ({ id, nome_completo: nome, ativo: true, status_contrato: "ativo" });
const boleto = (id: string, clienteId: string) => ({ id, cliente_id: clienteId, numero_parcela: 1, total_parcelas: 12, valor: 100, status: "nao_pago", suspensa: false, data_vencimento: VENCIDA });
const TEMPLATES = Array.from({ length: 31 }, (_, i) => ({
  id: `t${i + 1}`, tipo: "parcela_atrasada", dias_referencia: i + 1, titulo: "Parcela em atraso", corpo: "Olá {{nome}}, sua parcela venceu há {{dias_atraso}} dias.", emoji: "💳", is_active: true, updated_at: "2026-01-01",
}));

/** Aviso de atraso já enviado (no app + log). Sem chave = aviso antigo/de lote: cobertura desconhecida. */
function avisoAnterior(id: string, clienteId: string, criadoEm: string, chave: string | null) {
  return {
    notificacoes_cliente: { id, cliente_id: clienteId, tipo: "parcela_atrasada", evento: chave ? "parcela_atrasada" : null, chave_dedupe: chave, titulo: "x", mensagem: "x", created_at: criadoEm },
    notificacao_logs: { id: `log-${id}`, cliente_id: clienteId, notificacao_id: id, tipo: "parcela_atrasada", status: "enviada", created_at: criadoEm },
  };
}

/** Banco em memória com a trava real de integracao_tentar_trava (expiração em segundos). */
function montarBanco(inicial: Record<string, Linha[]>) {
  const rpcs: Record<string, (args: Linha) => unknown> = {};
  const banco = bancoFalso({ notificacao_templates: TEMPLATES, notificacoes_config: [], ...inicial }, rpcs);
  rpcs.integracao_tentar_trava = ({ p_nome, p_segundos }) => {
    const travas = banco.tabela("integracao_travas");
    const atual = travas.find((t) => t.nome === p_nome);
    if (atual && Date.parse(atual.ate) > Date.now()) return false;
    const ate = new Date(Date.now() + Number(p_segundos) * 1000).toISOString();
    if (atual) atual.ate = ate; else travas.push({ nome: p_nome, ate });
    return true;
  };
  rpcs.integracao_liberar_trava = ({ p_nome }) => {
    const travas = banco.tabela("integracao_travas");
    const i = travas.findIndex((t) => t.nome === p_nome);
    if (i >= 0) travas.splice(i, 1);
    return null;
  };
  estado.db = banco.db;
  return banco;
}

/** c1: já cobrada de b1 há 2 h; c2: há 20 h; c3: cobrada de b3, agora tem b3+b4; c4: aviso antigo sem chave; c5: nunca. */
async function cenario() {
  const anteriores = [
    avisoAnterior("n1", "c1", haHoras(2), await chaveDedupeCobranca("parcela_atrasada", haHoras(2).slice(0, 13), ["b1"])),
    avisoAnterior("n2", "c2", haHoras(20), await chaveDedupeCobranca("parcela_atrasada", haHoras(20).slice(0, 13), ["b2"])),
    avisoAnterior("n3", "c3", haHoras(2), await chaveDedupeCobranca("parcela_atrasada", haHoras(2).slice(0, 13), ["b3"])),
    avisoAnterior("n4", "c4", haHoras(2), null),
  ];
  return montarBanco({
    clientes: [cliente("c1", "Ana Souza"), cliente("c2", "Bia Lima"), cliente("c3", "Carla Dias"), cliente("c4", "Dora Reis"), cliente("c5", "Eva Melo")],
    boletos: [boleto("b1", "c1"), boleto("b2", "c2"), boleto("b3", "c3"), boleto("b4", "c3"), boleto("b5", "c4"), boleto("b6", "c5")],
    notificacoes_cliente: anteriores.map((a) => a.notificacoes_cliente),
    notificacao_logs: anteriores.map((a) => a.notificacao_logs),
  });
}

const novosAvisos = (banco: ReturnType<typeof montarBanco>) => banco.tabela("notificacoes_cliente").filter((n) => !/^n\d$/.test(n.id));

function pedido(metodo: "POST" | "PATCH", corpo: Linha) {
  return new Request("https://app.teste/api/admin/notificacoes/automacao", {
    method: metodo, headers: { "Content-Type": "application/json", Cookie: "admin_session=sessao-admin" }, body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("chave de deduplicação da cobrança", () => {
  it("é determinística (parcelas em ordem, sem repetição) e lista as parcelas cobertas", async () => {
    const chave = await chaveDedupeCobranca("parcela_atrasada", "2026-11-06T15", ["b2", "b1", "b2"]);
    expect(chave).toBe("cobranca:parcela_atrasada:2026-11-06T15:b1,b2");
    expect(await chaveDedupeCobranca("parcela_atrasada", "2026-11-06T15", ["b1", "b2"])).toBe(chave);
    expect(parcelasDaChave(chave)).toEqual(["b1", "b2"]);
  });
  it("acima de 40 parcelas guarda hash; aviso sem chave tem cobertura desconhecida", async () => {
    const muitas = await chaveDedupeCobranca("parcela_atrasada", "2026-11-06T15", Array.from({ length: 41 }, (_, i) => `b${i}`));
    expect(muitas).toMatch(/^cobranca:parcela_atrasada:2026-11-06T15:sha256:[0-9a-f]{64}$/);
    expect(parcelasDaChave(muitas)).toBeNull();
    expect(parcelasDaChave(null)).toBeNull();
    expect(parcelasDaChave("lote-qualquer")).toBeNull();
  });
  it("cliente fica de fora só quando todas as parcelas de agora já foram cobradas (na dúvida, não repete)", () => {
    expect(jaCobradaNoIntervalo(["b1"], [])).toBe(false);
    expect(jaCobradaNoIntervalo(["b1"], [["b1"]])).toBe(true);
    expect(jaCobradaNoIntervalo(["b1", "b2"], [["b1"]])).toBe(false);
    expect(jaCobradaNoIntervalo(["b1", "b2"], [["b1"], ["b2"]])).toBe(true);
    expect(jaCobradaNoIntervalo(["b1"], [null])).toBe(true);
  });
});

describe("Enviar agora: cooldown por cliente + parcela + tipo, mesmo com forcar", () => {
  it("pula quem já foi cobrada das mesmas parcelas nas últimas 12 h; parcela nova ou fora do prazo recebe", async () => {
    const banco = await cenario();
    const r = await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas") as Linha;
    expect(r).toMatchObject({ executado: true, enviadas: 3, ignoradas: 2, falhas: 0, cooldown_horas: 12, forcaram_envio: true });
    const novos = novosAvisos(banco);
    expect(novos.map((n) => n.cliente_id).sort()).toEqual(["c2", "c3", "c5"]);
    for (const n of novos) expect(n.evento).toBe("parcela_atrasada");
    expect(parcelasDaChave(novos.find((n) => n.cliente_id === "c3")!.chave_dedupe)).toEqual(["b3", "b4"]);
  });

  it("o cooldown vem de notificacoes_config (envio_imediato_cooldown_horas)", async () => {
    const banco = await cenario();
    banco.tabela("notificacoes_config").push({ chave: "envio_imediato_cooldown_horas", valor: "1", tipo: "number" });
    const r = await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas") as Linha;
    expect(r).toMatchObject({ enviadas: 5, ignoradas: 0, cooldown_horas: 1 });
  });

  it("rodada concorrente que já gravou o mesmo aviso: o banco recusa pela chave e conta como ignorada, não como falha", async () => {
    const banco = await cenario();
    // Outra rodada gravou o aviso de c5 nesta mesma hora, mas o log dela ainda não apareceu.
    banco.tabela("notificacoes_cliente").push({ id: "n9", cliente_id: "c5", tipo: "parcela_atrasada", evento: "parcela_atrasada", chave_dedupe: await chaveDedupeCobranca("parcela_atrasada", AGORA.toISOString().slice(0, 13), ["b6"]), created_at: AGORA.toISOString() });
    const r = await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas") as Linha;
    expect(r).toMatchObject({ enviadas: 2, ignoradas: 3, falhas: 0 });
    expect(banco.tabela("notificacoes_cliente").filter((n) => n.cliente_id === "c5")).toHaveLength(1);
  });

  it("duas rodadas automáticas simultâneas não duplicam o aviso de ninguém", async () => {
    const banco = montarBanco({
      clientes: [cliente("c1", "Ana Souza"), cliente("c2", "Bia Lima"), cliente("c3", "Carla Dias")],
      boletos: [boleto("b1", "c1"), boleto("b2", "c2"), boleto("b3", "c3")],
    });
    const [a, b] = await Promise.all([executarAutomacaoNotificacoes(ENV, "verificar_atrasos"), executarAutomacaoNotificacoes(ENV, "verificar_atrasos")]) as Linha[];
    expect(a.enviadas + b.enviadas).toBe(3);
    expect(a.ignoradas + b.ignoradas).toBe(3);
    expect(a.falhas + b.falhas).toBe(0);
    expect(banco.tabela("notificacoes_cliente").map((n) => n.cliente_id).sort()).toEqual(["c1", "c2", "c3"]);
  });
});

describe("trava do envio em massa", () => {
  it(`um envio em massa a cada ${INTERVALO_MINIMO_ENVIO_MASSA_MIN} min: o segundo recebe o motivo e não envia nada`, async () => {
    const banco = await cenario();
    expect(await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas")).toMatchObject({ executado: true, enviadas: 3 });
    const total = banco.tabela("notificacoes_cliente").length;

    expect(await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas")).toMatchObject({
      executado: false, bloqueado: "envio_em_massa_recente", status: 409, minutosDesdeUltimo: 0, erro: expect.stringContaining("Envio em massa já executado há menos de 1 min"),
    });
    vi.setSystemTime(new Date(AGORA.getTime() + 4 * 60_000));
    expect(await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas")).toMatchObject({ status: 409, minutosDesdeUltimo: 4, erro: "Envio em massa já executado há 4 min. Aguarde 6 min para enviar de novo." });
    expect(banco.tabela("notificacoes_cliente")).toHaveLength(total);

    // Passado o intervalo, roda de novo, e o cooldown por cliente segura todo mundo.
    vi.setSystemTime(new Date(AGORA.getTime() + (INTERVALO_MINIMO_ENVIO_MASSA_MIN + 1) * 60_000));
    expect(await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas")).toMatchObject({ executado: true, enviadas: 0, ignoradas: 5 });
    expect(banco.tabela("notificacoes_cliente")).toHaveLength(total);
  });

  it("sem a trava no banco, recusa o envio em massa (503) em vez de arriscar repetição", async () => {
    await cenario();
    const semTrava = bancoFalso({}, { integracao_tentar_trava: () => { throw new Error("função não existe"); } });
    estado.db = { ...(estado.db as Linha), rpc: (semTrava.db as Linha).rpc };
    expect(await executarAutomacaoNotificacoes(ENV, "enviar_agora_todas")).toMatchObject({ executado: false, bloqueado: "trava_indisponivel", status: 503 });
  });

  it("verificar atrasos (sem forçar) não usa a trava do envio em massa", async () => {
    const banco = await cenario();
    await executarAutomacaoNotificacoes(ENV, "verificar_atrasos");
    await executarAutomacaoNotificacoes(ENV, "verificar_atrasos");
    expect(banco.tabela("integracao_travas")).toHaveLength(0);
  });
});

describe("rota do painel: 409, auditoria e motivo real", () => {
  it("POST forçado responde 409 no segundo clique e audita os dois (ator, forcar, contagens, motivo)", async () => {
    const banco = await cenario();
    const primeiro = await adminNotificacoes(pedido("POST", { acao: "enviar_agora_todas" }), ENV);
    expect(primeiro?.status).toBe(200);
    const segundo = await adminNotificacoes(pedido("POST", { acao: "enviar_agora_todas" }), ENV);
    expect(segundo?.status).toBe(409);
    expect(await segundo!.json()).toMatchObject({ codigo: "envio_em_massa_recente", erro: expect.stringContaining("Envio em massa já executado há") });

    const auditoria = banco.tabela("logs_alteracoes").filter((l) => l.acao === "executou_automacao_notificacoes");
    expect(auditoria).toHaveLength(2);
    expect(auditoria[0]).toMatchObject({ usuario: "colab-1", entidade: "notificacoes_cliente", detalhes: { acao: "enviar_agora_todas", forcar: true, executado: true, enviadas: 3, ignoradas: 2, falhas: 0, cooldown_horas: 12, motivo: null } });
    expect(auditoria[1].detalhes).toMatchObject({ forcar: true, executado: false, enviadas: 0, motivo: "envio_em_massa_recente" });
  });

  it("com a Central de lotes ligada, devolve executado:false com a mensagem e audita o motivo", async () => {
    const banco = await cenario();
    banco.tabela("notificacoes_config").push({ chave: "central_lotes_ativa", valor: "true", tipo: "boolean" });
    const resposta = await adminNotificacoes(pedido("POST", { acao: "verificar_atrasos" }), ENV);
    expect(resposta?.status).toBe(200);
    expect(await resposta!.json()).toMatchObject({ executado: false, ignorado: "central_de_lotes_ativa", mensagem: expect.stringContaining("Central de Notificações") });
    expect(banco.tabela("logs_alteracoes").at(-1)).toMatchObject({ acao: "executou_automacao_notificacoes", detalhes: { forcar: false, executado: false, motivo: "central_de_lotes_ativa" } });
    expect(novosAvisos(banco)).toHaveLength(0);
  });

  it("PATCH da configuração grava antes/depois na auditoria", async () => {
    const banco = await cenario();
    const resposta = await adminNotificacoes(pedido("PATCH", { atraso_habilitado: true, envio_imediato_cooldown_horas: 24 }), ENV);
    expect(resposta?.status).toBe(200);
    expect((await resposta!.json() as Linha).config.envio_imediato_cooldown_horas).toBe(24);
    const log = banco.tabela("logs_alteracoes").find((l) => l.acao === "alterou_config_automacao_notificacoes");
    expect(log).toMatchObject({ usuario: "colab-1", entidade: "notificacoes_config" });
    expect(log!.detalhes.antes).toMatchObject({ envio_imediato_cooldown_horas: 12, atraso_habilitado: true });
    expect(log!.detalhes.depois).toMatchObject({ envio_imediato_cooldown_horas: 24, atraso_habilitado: true });
  });
});
