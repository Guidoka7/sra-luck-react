import { describe, expect, it } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { eventoDaRequisicao, eventoDoLogin, jornadaApi, mascararCpf, motivoDataNascimento, registrarAcaoCliente } from "./jornada-eventos";
import { criarTokenSessao } from "./session";
import type { Env } from "./supabase";

const SEGREDO = "segredo-de-sessao-de-teste-0123456789abcdef";
const env = { CLIENTE_SESSION_SECRET: SEGREDO } as Env;
const MARIA = "11111111-1111-4111-8111-111111111111";
const BOLETO = "22222222-2222-4222-8222-222222222222";

describe("motivo do login, em linguagem simples e sem expor a data", () => {
  it("dia e mês invertidos", () => {
    expect(motivoDataNascimento("1990-05-03", "1990-03-05")).toMatch(/dia e o mês invertidos/);
  });
  it("aponta exatamente qual parte da data está errada", () => {
    expect(motivoDataNascimento("1991-03-05", "1990-03-05")).toBe("O CPF está certo, mas a data de nascimento não confere com o cadastro (o ano está diferente).");
    expect(motivoDataNascimento("1991-04-05", "1990-03-05")).toMatch(/o mês e o ano estão diferentes/);
    expect(motivoDataNascimento("1990-03-05", null)).toMatch(/não tem data de nascimento no cadastro/);
  });
  it("CPF sem cadastro aparece mascarado; nunca o número inteiro", () => {
    expect(mascararCpf("12345678901")).toBe("***.***.*89-01");
    const e = eventoDoLogin({ tipo: "cpf_nao_cadastrado", cpf: "12345678901" });
    expect(e).toMatchObject({ resultado: "falha", identificacao: "***.***.*89-01", descricao: "tentou entrar no app e não conseguiu" });
    expect(JSON.stringify(e)).not.toContain("12345678901");
  });
  it("cada motivo do login vira uma frase", () => {
    expect(eventoDoLogin({ tipo: "ok", clienteId: MARIA })).toMatchObject({ resultado: "ok", descricao: "entrou no app", clienteId: MARIA });
    expect(eventoDoLogin({ tipo: "formato", cpfDigitos: 9, dataValida: true }).motivo).toMatch(/incompleto \(9 de 11/);
    expect(eventoDoLogin({ tipo: "acesso_nao_liberado", clienteId: MARIA }).motivo).toMatch(/ainda não foi liberado/);
    expect(eventoDoLogin({ tipo: "muitas_tentativas", cpf: "12345678901" }).motivo).toMatch(/15 minutos/);
  });
});

describe("ações da cliente no app", () => {
  it("ação que deu certo, ação que falhou; leitura só quando quebra", () => {
    expect(eventoDaRequisicao("POST", `/api/cliente/boletos/${BOLETO}/anexar`, 200)).toMatchObject({ resultado: "ok", descricao: "anexou o comprovante", area: "pagamento" });
    expect(eventoDaRequisicao("POST", `/api/cliente/boletos/${BOLETO}/anexar`, 413)).toMatchObject({ resultado: "falha", descricao: "tentou anexar o comprovante e não conseguiu" });
    expect(eventoDaRequisicao("GET", "/api/cliente/boletos", 200)).toBeNull();
    expect(eventoDaRequisicao("GET", "/api/cliente/boletos", 500)).toMatchObject({ resultado: "falha", descricao: "tentou abrir os boletos e o sistema falhou" });
    expect(eventoDaRequisicao("GET", "/api/cliente/agenda", 403)).toMatchObject({ descricao: "tentou abrir a agenda, mas o acesso está bloqueado" });
  });
  it("ignora ruído: telemetria, leitura de notificação, sessão vencida", () => {
    expect(eventoDaRequisicao("POST", "/api/cliente/app-telemetry", 200)).toBeNull();
    expect(eventoDaRequisicao("POST", "/api/cliente/notificacoes/abc/ler", 200)).toBeNull();
    expect(eventoDaRequisicao("POST", "/api/cliente/agendar", 401)).toBeNull();
  });

  it("grava o comprovante com a parcela e o motivo que a cliente viu", async () => {
    const { db, tabela } = bancoFalso({ boletos_todos: [{ id: BOLETO, numero_parcela: 3, total_parcelas: 12 }] });
    const token = await criarTokenSessao(MARIA, SEGREDO);
    const pedido = new Request(`https://app.teste/api/cliente/boletos/${BOLETO}/anexar`, { method: "POST", headers: { Cookie: `cliente_session=${token}` } });
    const resposta = new Response(JSON.stringify({ erro: "O arquivo passa de 10 MB." }), { status: 413, headers: { "Content-Type": "application/json" } });
    await registrarAcaoCliente(pedido, resposta, env, { db, requestId: "rid-1" });
    expect(tabela("eventos_jornada")).toEqual([expect.objectContaining({
      cliente_id: MARIA, resultado: "falha", acao: "comprovante_anexado", request_id: "rid-1",
      descricao: "tentou anexar o comprovante da parcela 3/12 e não conseguiu", motivo: "O arquivo passa de 10 MB.",
      rota: "/api/cliente/boletos/:id/anexar", status_http: 413,
    })]);
  });

  it("sem sessão ou vindo de outro site não grava nada", async () => {
    const { db, tabela } = bancoFalso();
    const token = await criarTokenSessao(MARIA, SEGREDO);
    await registrarAcaoCliente(new Request("https://app.teste/api/cliente/agendar", { method: "POST" }), new Response("{}", { status: 400 }), env, { db });
    await registrarAcaoCliente(new Request("https://app.teste/api/cliente/agendar", { method: "POST", headers: { Origin: "https://outro.site", Cookie: `cliente_session=${token}` } }), new Response("{}", { status: 403 }), env, { db });
    expect(tabela("eventos_jornada")).toHaveLength(0);
  });
});

describe("Atividade no Dev Console: Problemas | Deu certo", () => {
  it("separa as colunas, põe o nome da cliente na frase e agrupa motivos repetidos", async () => {
    const agora = new Date().toISOString();
    const { db } = bancoFalso({
      clientes: [{ id: MARIA, nome_completo: "Maria da Silva Souza", ativo: true }],
      colaboradores: [{ id: "c1", auth_user_id: "auth-1", nome: "Ana Paula" }],
      eventos_jornada: [
        { id: "e1", criado_em: agora, cliente_id: MARIA, ator: "cliente", area: "login", acao: "login", resultado: "ok", descricao: "entrou no app" },
        { id: "e2", criado_em: agora, cliente_id: MARIA, ator: "cliente", area: "login", acao: "login", resultado: "falha", descricao: "tentou entrar no app e não conseguiu", motivo: "data errada" },
        { id: "e3", criado_em: agora, cliente_id: null, ator: "cliente", area: "login", acao: "login", resultado: "falha", descricao: "tentou entrar no app e não conseguiu", motivo: "data errada", identificacao: "***.***.*89-01" },
        { id: "e4", criado_em: agora, cliente_id: MARIA, ator: "sistema", area: "agenda", acao: "agenda_cirurgica_liberada", resultado: "alerta", descricao: "teve a agenda cirúrgica liberada antes do processo", motivo: "Liberada com o pagamento ainda não estava quitado." },
      ],
      logs_alteracoes: [{ id: "l1", created_at: agora, usuario: "auth-1", acao: "confirmou_assinatura_termos", entidade: "agendamentos", entidade_id: "x" }],
    });
    const r = await jornadaApi(new Request("https://app.teste/api/admin/monitoramento-jornada?dias=1"), env, { db, autorizado: true });
    const d = await r!.json() as any;
    expect(d.resumo).toMatchObject({ deuCerto: 2, falhas: 2, alertas: 1, clientesComProblema: 1 });
    expect(d.sucessos.map((s: any) => s.frase)).toEqual(expect.arrayContaining(["Maria Souza entrou no app", "Ana Paula (equipe) confirmou a assinatura dos termos"]));
    expect(d.problemas.map((s: any) => s.frase)).toEqual(expect.arrayContaining([
      "Maria Souza tentou entrar no app e não conseguiu",
      "Alguém com o CPF ***.***.*89-01 tentou entrar no app e não conseguiu",
      "Maria Souza teve a agenda cirúrgica liberada antes do processo",
    ]));
    expect(d.motivosFrequentes).toEqual([expect.objectContaining({ motivo: "data errada", total: 2 })]);
  });

  it("sem a migration_127: avisa em vez de quebrar", async () => {
    const { db } = bancoFalso();
    const quebrado = { ...(db as object), from: (t: string) => t === "eventos_jornada" ? { select: () => ({ gte: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: "relation does not exist" } }) }) }) }) } : (db as any).from(t) } as any;
    const r = await jornadaApi(new Request("https://app.teste/api/admin/monitoramento-jornada"), env, { db: quebrado, autorizado: true });
    expect(r!.status).toBe(503);
    expect((await r!.json() as any).codigo).toBe("MIGRATION_127_PENDENTE");
  });
});
