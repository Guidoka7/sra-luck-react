import { afterEach, describe, expect, it, vi } from "vitest";
import { publicError } from "./http-security";
import { registrarEvento } from "./jornada-eventos";
import type { Env } from "./supabase";

const env = {} as Env;
const evento = { area: "login", acao: "login", descricao: "tentou entrar no app", resultado: "falha" as const };

afterEach(() => vi.restoreAllMocks());

describe("auditoria sem expor informações privadas nos logs", () => {
  it("erro público mantém resposta genérica e nunca imprime o erro bruto do provedor", () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = "Bearer token-sintetico-super-secreto-123456";
    const cpf = "12345678901";
    const provider = { message: `Unauthorized ${secret} CPF ${cpf}`, response: { url: `https://example.invalid?token=${secret}` } };
    expect(publicError(provider)).toBe("Não foi possível concluir a operação agora.");
    expect(JSON.stringify(output.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(output.mock.calls)).not.toContain(cpf);
    expect(JSON.stringify(output.mock.calls)).toContain("PUBLIC_ERROR_BACKEND");
  });

  it("mantém mensagem segura customizada e não expõe motivo interno", () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(publicError(new Error("senha: confidencial"), "Falha ao enviar Web Push.")).toBe("Falha ao enviar Web Push.");
    expect(JSON.stringify(output.mock.calls)).not.toContain("confidencial");
  });

  it("falha Supabase retornada em error é registrada como código fixo sem bloquear cliente", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = {
      from: (_table: string) => ({
        insert: async (_payload: unknown) => ({ data: null, error: { message: "CPF 12345678901" } }),
      }),
    };
    await expect(registrarEvento(env, evento, { db: fake as never })).resolves.toBeUndefined();
    expect(JSON.stringify(warn.mock.calls)).toContain("JORNADA_EVENTO_GRAVACAO_FALHOU");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("12345678901");
  });

  it("exceção na telemetria também não derruba a requisição nem expõe detalhes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = {
      from: () => ({ insert: async () => { throw new Error("CPF 12345678901"); } }),
    };
    await expect(registrarEvento(env, evento, { db: fake as never })).resolves.toBeUndefined();
    expect(JSON.stringify(warn.mock.calls)).toContain("JORNADA_EVENTO_GRAVACAO_FALHOU");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("12345678901");
  });

  it("sucesso da escrita não gera alerta falso", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = {
      from: () => ({ insert: async () => ({ data: null, error: null }) }),
    };
    await registrarEvento(env, evento, { db: fake as never });
    expect(warn).not.toHaveBeenCalled();
  });
});
