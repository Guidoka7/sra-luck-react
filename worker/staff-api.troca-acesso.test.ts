import { beforeEach, describe, expect, it, vi } from "vitest";
import { staffApi } from "./staff-api";
import { authorizeDevConsoleRequest } from "./dev-console-auth";
import { criarTokenAdmin } from "./session";

/**
 * SL-05 (auditoria 06/11/2026): troca de e-mail/senha do colaborador.
 * A RPC auditada (cadastro + logs_alteracoes) roda ANTES do Supabase Auth;
 * se a RPC recusar, o login não muda; se o Auth recusar depois, o cadastro
 * volta ao estado anterior pela mesma RPC.
 */

type Linha = Record<string, unknown>;

const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  updateUserById: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  inserts: [] as { table: string; row: unknown }[],
  ator: {} as Record<string, unknown>,
  alvo: {} as Record<string, unknown>,
}));

vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    from(table: string) {
      const ops: unknown[][] = [];
      const query: any = new Proxy({}, {
        get(_t, key) {
          if (key === "then") {
            return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
              const insert = ops.find((op) => op[0] === "insert");
              if (insert) {
                state.inserts.push({ table, row: insert[1] });
                return Promise.resolve({ data: null, error: null }).then(resolve, reject);
              }
              const porAuth = ops.some((op) => op[0] === "eq" && op[1] === "auth_user_id");
              const data = table === "colaboradores" ? (porAuth ? state.ator : state.alvo) : null;
              return Promise.resolve({ data, error: null }).then(resolve, reject);
            };
          }
          return (...args: unknown[]) => { ops.push([key, ...args]); return query; };
        },
      });
      return query;
    },
    rpc: state.rpc,
    auth: { admin: { updateUserById: state.updateUserById, createUser: state.createUser, deleteUser: state.deleteUser } },
  }),
}));

const SECRET = "segredo-de-sessao-apenas-para-teste-de-equipe";
const DEV_TOKEN = "token-tecnico-do-dev-console-com-mais-de-32-caracteres";
const env = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-de-teste",
  CLIENTE_SESSION_SECRET: SECRET,
  DEV_CONSOLE_SERVICE_TOKEN: DEV_TOKEN,
};

const ADMIN_AUTH_ID = "11111111-1111-4111-8111-111111111111";
const ALVO_AUTH_ID = "22222222-2222-4222-8222-222222222222";
const SENHA = "senha-temporaria-bem-longa";

async function patch(body: Linha) {
  const cookie = `admin_session=${await criarTokenAdmin(ADMIN_AUTH_ID, SECRET)}`;
  return staffApi(new Request("https://app.test/api/admin/staff/alvo", {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  }), env);
}

async function viaDevConsole(path: string, method: string, body?: Linha) {
  const autorizada = await authorizeDevConsoleRequest(new Request(`https://app.test${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-dev-console-token": DEV_TOKEN,
      "x-dev-actor-id": "ana",
      "x-dev-actor-role": "owner",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env);
  expect(autorizada).toBeInstanceOf(Request);
  return staffApi(autorizada as Request, env);
}

const lerCorpo = async (response: Response | null) => (await response!.json()) as Record<string, any>;
const chamadasRpcSalvar = () => state.rpc.mock.calls.filter((c) => c[0] === "admin_salvar_colaborador_auditado");
const logsSenha = () => state.inserts.filter((i) => i.table === "logs_alteracoes" && (i.row as Linha).acao === "redefiniu_senha_colaborador");

beforeEach(() => {
  vi.clearAllMocks();
  state.inserts = [];
  state.ator = { id: "staff-admin", auth_user_id: ADMIN_AUTH_ID, cargo: "administrativo", ativo: true, permissoes: [] };
  state.alvo = { id: "alvo", auth_user_id: ALVO_AUTH_ID, nome: "Ana", email: "ana@exemplo.invalid", cargo: "sdr", ativo: true, permissoes: ["clientes.ver"] };
  state.rpc.mockResolvedValue({ data: { id: "alvo", nome: "Ana Souza", email: "nova@exemplo.invalid", cargo: "sdr", ativo: true }, error: null });
  state.updateUserById.mockResolvedValue({ data: { user: { id: ALVO_AUTH_ID } }, error: null });
});

describe("PATCH /api/admin/staff/:id — ordem RPC auditada → login", () => {
  it("sucesso: salva o cadastro auditado antes de trocar e-mail e senha", async () => {
    const response = await patch({ nome: "Ana Souza", email: "Nova@Exemplo.invalid", senhaTemporaria: SENHA });

    expect(response?.status).toBe(200);
    expect((await lerCorpo(response)).colaborador.email).toBe("nova@exemplo.invalid");
    const [chamada] = chamadasRpcSalvar();
    expect(chamadasRpcSalvar()).toHaveLength(1);
    expect(chamada[1]).toMatchObject({ p_actor_auth_id: ADMIN_AUTH_ID, p_id: "alvo", p_dados: { nome: "Ana Souza", email: "nova@exemplo.invalid" } });
    expect(chamada[1].p_dados).not.toHaveProperty("senhaTemporaria");
    expect(state.updateUserById).toHaveBeenCalledWith(ALVO_AUTH_ID, { email: "nova@exemplo.invalid", email_confirm: true, password: SENHA });
    expect(state.rpc.mock.invocationCallOrder[0]).toBeLessThan(state.updateUserById.mock.invocationCallOrder[0]);
    expect(logsSenha()).toHaveLength(1);
    expect(logsSenha()[0].row).toMatchObject({ usuario: "staff-admin", entidade: "colaboradores", entidade_id: "alvo" });
  });

  it("sucesso só com senha: passa pela RPC auditada e redefine o login", async () => {
    const response = await patch({ senhaTemporaria: SENHA });

    expect(response?.status).toBe(200);
    expect(Object.keys(chamadasRpcSalvar()[0][1].p_dados)).toEqual(["updated_at"]);
    expect(state.updateUserById).toHaveBeenCalledWith(ALVO_AUTH_ID, { password: SENHA });
    expect(logsSenha()).toHaveLength(1);
  });

  it.each([
    [{ code: "42501", message: "STAFF_FORBIDDEN" }, 403],
    [{ code: "P0001", message: "STAFF_INVALID_EMAIL" }, 400],
    [{ code: "22P02", message: "invalid input syntax for type uuid" }, 400],
  ])("falha da RPC (%j): senha e e-mail não mudam e nada é registrado", async (erro, status) => {
    state.rpc.mockResolvedValue({ data: null, error: erro });

    const response = await patch({ email: "nova@exemplo.invalid", senhaTemporaria: SENHA });

    expect(response?.status).toBe(status);
    expect(state.updateUserById).not.toHaveBeenCalled();
    expect(logsSenha()).toHaveLength(0);
    expect(chamadasRpcSalvar()).toHaveLength(1);
  });

  it("falha do login depois da RPC: o cadastro volta ao estado anterior pela RPC auditada", async () => {
    state.updateUserById.mockResolvedValue({ data: null, error: { message: "email already registered" } });

    const response = await patch({ nome: "Ana Souza", email: "nova@exemplo.invalid", cargo: "financeiro", senhaTemporaria: SENHA });

    expect(response?.status).toBe(400);
    const corpo = await lerCorpo(response);
    expect(corpo.erro).toMatch(/Nenhuma alteração foi salva/);
    expect(JSON.stringify(corpo)).not.toMatch(/already registered/);
    const chamadas = chamadasRpcSalvar();
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1][1]).toMatchObject({ p_actor_auth_id: ADMIN_AUTH_ID, p_id: "alvo" });
    expect(chamadas[1][1].p_dados).toEqual({ nome: "Ana", email: "ana@exemplo.invalid", cargo: "sdr", updated_at: expect.any(String) });
    expect(logsSenha()).toHaveLength(0);
  });

  it("falha do login só com senha: não há cadastro a reverter nem log de senha", async () => {
    state.updateUserById.mockResolvedValue({ data: null, error: { message: "weak password" } });

    const response = await patch({ senhaTemporaria: SENHA });

    expect(response?.status).toBe(400);
    expect(chamadasRpcSalvar()).toHaveLength(1);
    expect(logsSenha()).toHaveLength(0);
  });

  it("falha do login e da reversão: responde erro explícito, sem fingir sucesso", async () => {
    state.updateUserById.mockResolvedValue({ data: null, error: { message: "auth down" } });
    state.rpc
      .mockResolvedValueOnce({ data: { id: "alvo" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "40001", message: "serialization failure" } });

    const response = await patch({ email: "nova@exemplo.invalid" });

    expect(response?.status).toBe(500);
    expect((await lerCorpo(response)).codigo).toBe("STAFF_ACESSO_NAO_ATUALIZADO");
    expect(chamadasRpcSalvar()).toHaveLength(2);
  });
});

describe("ator técnico do Dev Console na gestão da equipe", () => {
  it("PATCH com senha é recusado antes da RPC e do login", async () => {
    const response = await viaDevConsole("/api/admin/staff/alvo", "PATCH", { senhaTemporaria: SENHA, email: "nova@exemplo.invalid" });

    expect(response?.status).toBe(403);
    expect((await lerCorpo(response)).codigo).toBe("STAFF_AUDIT_ACTOR_REQUIRED");
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.updateUserById).not.toHaveBeenCalled();
    expect(state.inserts).toHaveLength(0);
  });

  it("POST não cria login e DELETE não chama a RPC", async () => {
    const criar = await viaDevConsole("/api/admin/staff", "POST", { nome: "Nova", email: "nova@exemplo.invalid", cargo: "sdr", senhaTemporaria: SENHA });
    const excluir = await viaDevConsole("/api/admin/staff/alvo", "DELETE");

    expect(criar?.status).toBe(403);
    expect(excluir?.status).toBe(403);
    expect(state.createUser).not.toHaveBeenCalled();
    expect(state.deleteUser).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("leitura da equipe continua disponível", async () => {
    const response = await viaDevConsole("/api/admin/staff", "GET");
    expect(response?.status).toBe(200);
  });
});
