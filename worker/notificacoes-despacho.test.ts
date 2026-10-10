import { afterEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { despacharPushPendentes } from "./notificacoes-despacho";
import type { Env } from "./supabase";

const env = { SUPABASE_URL: "https://unit.test.invalid", SUPABASE_SERVICE_ROLE_KEY: "fake-key-not-secret" } as Env;
const log = { id: "log-1", cliente_id: "client-1", notificacao_id: "notice-1", referencia_id: null, push_status: "pendente", created_at: new Date().toISOString() };
const aviso = { id: "notice-1", titulo: "Aviso de teste", mensagem: "Mensagem sintética", destino: "agenda" };
const enviar = vi.fn(async () => ({
  configurado: true, assinaturas: 1, enviadas: 1, falhas: 0, removidas: 0, erros: [],
}));

function fakeBase() {
  return bancoFalso({ notificacao_logs: [{ ...log }], notificacoes_cliente: [{ ...aviso }] });
}

function overrideFrom(db: unknown, callback: (table: string, builder: Record<string, any>) => void) {
  const base = db as { from: (nome: string) => Record<string, any>; rpc: (...args: any[]) => Promise<any> };
  return {
    ...base,
    from(nome: string) {
      const builder = base.from(nome);
      callback(nome, builder);
      return builder;
    },
  } as never;
}

afterEach(() => { vi.restoreAllMocks(); enviar.mockClear(); });

describe("despacho de push diante de erros PostgREST", () => {
  it("erro ao listar pendentes não parece lista vazia sem diagnóstico", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, tabela } = fakeBase();
    const fake = overrideFrom(db, (table, query) => {
      if (table !== "notificacao_logs") return;
      const original = query.select;
      query.select = (...args: unknown[]) => {
        const builder = original(...args);
        builder.then = (onSuccess: (value: unknown) => unknown) =>
          Promise.resolve({ data: null, error: { code: "DB_UNAVAILABLE" } }).then(onSuccess);
        return builder;
      };
    });
    const result = await despacharPushPendentes(env, {}, { db: fake, enviar: enviar as never });
    expect(result).toEqual({ processados: 0, enviados: 0 });
    expect(tabela("notificacao_logs")[0].push_status).toBe("pendente");
    expect(enviar).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).toContain("PUSH_PENDENTES_CONSULTA_FALHOU");
  });

  it("erro na consulta do aviso não vira sem_notificacao nem dispara push", async () => {
    const { db, tabela } = fakeBase();
    const fake = overrideFrom(db, (table, query) => {
      if (table === "notificacoes_cliente") query.maybeSingle = async () => ({
        data: null, error: { code: "DB_UNAVAILABLE", message: "Falha simulada" },
      });
    });
    const result = await despacharPushPendentes(env, {}, { db: fake, enviar: enviar as never });
    expect(result).toEqual({ processados: 1, enviados: 0 });
    expect(tabela("notificacao_logs")[0].push_status).toBe("falhou");
    expect(tabela("notificacao_logs")[0].erro_mensagem).toBe("PUSH_AVISO_CONSULTA_FALHOU");
    expect(enviar).not.toHaveBeenCalled();
  });

  it("ausência real de aviso continua marcada sem_notificacao", async () => {
    const { db, tabela } = bancoFalso({ notificacao_logs: [{ ...log }], notificacoes_cliente: [] });
    const result = await despacharPushPendentes(env, {}, { db, enviar: enviar as never });
    expect(result).toEqual({ processados: 1, enviados: 0 });
    expect(tabela("notificacao_logs")[0].push_status).toBe("sem_notificacao");
    expect(enviar).not.toHaveBeenCalled();
  });

  it("erro ao reservar não envia e registra código fixo", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, tabela } = fakeBase();
    const fake = overrideFrom(db, (table, query) => {
      if (table !== "notificacao_logs") return;
      const original = query.update;
      query.update = (patch: Record<string, any>) => {
        const builder = original(patch);
        if (patch.push_status === "enviando") builder.maybeSingle = async () => ({
          data: null, error: { code: "DB_UNAVAILABLE" },
        });
        return builder;
      };
    });
    const result = await despacharPushPendentes(env, {}, { db: fake, enviar: enviar as never });
    expect(result).toEqual({ processados: 0, enviados: 0 });
    expect(tabela("notificacao_logs")[0].push_status).toBe("pendente");
    expect(enviar).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).toContain("PUSH_RESERVA_PERSISTENCIA_FALHOU");
  });

  it("envio aceito com falha no status NÃO é repetido e gera incidente", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db } = fakeBase();
    const fake = overrideFrom(db, (table, query) => {
      if (table !== "notificacao_logs") return;
      const original = query.update;
      query.update = (patch: Record<string, any>) => {
        const builder = original(patch);
        if (Object.hasOwn(patch, "push_enviadas")) {
          builder.then = (onSuccess: (value: unknown) => unknown) =>
            Promise.resolve({ data: null, error: { code: "DB_UNAVAILABLE" } }).then(onSuccess);
        }
        return builder;
      };
    });
    const result = await despacharPushPendentes(env, {}, { db: fake, enviar: enviar as never });
    expect(result).toEqual({ processados: 1, enviados: 1 });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).toContain("PUSH_RESULTADO_STATUS_PERSISTENCIA_FALHOU");
  });

  it("envio normal continua processando e marcando o status", async () => {
    const { db, tabela } = fakeBase();
    const result = await despacharPushPendentes(env, {}, { db, enviar: enviar as never });
    expect(result).toEqual({ processados: 1, enviados: 1 });
    expect(tabela("notificacao_logs")[0].push_status).toBe("enviada");
  });
});
