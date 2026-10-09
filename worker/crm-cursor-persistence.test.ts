import { describe, expect, it } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { carregarContatosDoEspelho } from "./crm-espelho";
import { avancarContagens } from "./crm-contagens";
import type { Env } from "./supabase";

const env = {} as Env;

// PostgREST/Supabase may RESOLVE a promise with { error } on an HTTP failure.
// Simulate that behaviour without any connection, credentials or customer data.
function bancoQueFalha(metodo: "maybeSingle" | "upsert") {
  const { db } = bancoFalso();
  const base = db as unknown as {
    from: (table: string) => Record<string, (...args: unknown[]) => unknown>;
    rpc: (...args: unknown[]) => Promise<unknown>;
  };
  const simulado = {
    ...base,
    from(table: string) {
      const builder = base.from(table);
      if (table === "integracao_catalogos") {
        builder[metodo] = () => Promise.resolve({
          data: null,
          error: { code: "SIMULATED_DATABASE_ERROR", message: "Não persistiu" },
        });
      }
      return builder;
    },
  };
  return simulado as never;
}

describe("carga RD não mascara falha de persistência de cursores", () => {
  it("contatos: falha de leitura não é confundida com carga ainda não iniciada", async () => {
    await expect(carregarContatosDoEspelho(env, {
      db: bancoQueFalha("maybeSingle"), pagina: async () => [],
    })).rejects.toThrow("ESPELHO_CONTATOS_CURSOR_LEITURA_FALHOU");
  });

  it("contatos: gravação recusada interrompe a rodada em vez de retornar sucesso", async () => {
    await expect(carregarContatosDoEspelho(env, {
      db: bancoQueFalha("upsert"), pagina: async () => [],
    })).rejects.toThrow("ESPELHO_CONTATOS_CURSOR_GRAVACAO_FALHOU");
  });

  it("contagens: falha de leitura não reinicia a varredura dos 15 funis", async () => {
    await expect(avancarContagens(env, {
      db: bancoQueFalha("maybeSingle"),
    })).rejects.toThrow("CONTAGENS_CURSOR_LEITURA_FALHOU");
  });

  it("contagens: gravação recusada interrompe a rodada sem declarar cursor completo", async () => {
    await expect(avancarContagens(env, {
      db: bancoQueFalha("upsert"),
      funis: async () => ["f".repeat(24)],
      usuarios: async () => [],
      pagina: async () => [],
      paginaContatos: async () => [],
      espelhoVazio: async () => true,
    })).rejects.toThrow("CONTAGENS_CURSOR_GRAVACAO_FALHOU");
  });
});
