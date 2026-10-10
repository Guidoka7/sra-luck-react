import { describe, expect, it } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { carregarContatosDoEspelho, limparEspelho } from "./crm-espelho";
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

// Simula RPCs com respostas HTTP de erro sem nunca acessar o banco real.
function bancoComFalhaRpc(nomeRpc: string, resultado: { data: unknown; error: unknown }) {
  const { db } = bancoFalso();
  // O utilitário retorna db tipado como 'never' para impedir acesso real;
  // para compor o fake, usamos uma interface estrutural explicitamente sintética.
  const original = db as unknown as {
    from: (nome: string) => Record<string, (...args: unknown[]) => unknown>;
    rpc: (nome: string, args: Record<string, unknown>) => Promise<unknown>;
  };
  return {
    ...original,
    rpc: async (nome: string, args: Record<string, unknown>) =>
      nome === nomeRpc ? resultado : original.rpc(nome, args),
  } as never;
}

// Simula PostgREST retornando { error } após DELETE; todos os IDs são sintéticos.
function bancoComFalhaDelete(tabela: string) {
  const { db } = bancoFalso();
  let solicitouContatos = false;
  const original = db as unknown as {
    from: (nome: string) => Record<string, (...args: unknown[]) => any>;
    rpc: (nome: string, args: Record<string, unknown>) => Promise<unknown>;
  };
  const simulado = {
    ...original,
    from(nome: string) {
      if (nome === "crm_rd_contatos") solicitouContatos = true;
      const query = original.from(nome);
      if (nome !== tabela) return query;
      const antigoDelete = query.delete;
      query.delete = () => {
        const chain = antigoDelete();
        chain.lt = () => Promise.resolve({ data: null, error: { code: "DB_FAILURE" } });
        return chain;
      };
      return query;
    },
  };
  return { db: simulado as never, contatosAcessados: () => solicitouContatos };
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
  it("contatos: erro da RPC de aquisição nunca autoriza varredura", async () => {
    let consultouRD = false;
    await expect(carregarContatosDoEspelho(env, {
      db: bancoComFalhaRpc("integracao_tentar_trava", { data: null, error: { code: "DB_FAILURE" } }),
      pagina: async () => { consultouRD = true; return []; },
    })).rejects.toThrow("ESPELHO_CONTATOS_TRAVA_AQUISICAO_FALHOU");
    expect(consultouRD).toBe(false);
  });

  it("contatos: resposta sem boolean válido não é assumida como trava adquirida", async () => {
    await expect(carregarContatosDoEspelho(env, {
      db: bancoComFalhaRpc("integracao_tentar_trava", { data: null, error: null }),
      pagina: async () => [],
    })).rejects.toThrow("ESPELHO_CONTATOS_TRAVA_AQUISICAO_FALHOU");
  });

  it("contagens: falha da RPC de aquisição não inicia duas varreduras concorrentes", async () => {
    let consultouRD = false;
    await expect(avancarContagens(env, {
      db: bancoComFalhaRpc("integracao_tentar_trava", { data: null, error: { code: "DB_FAILURE" } }),
      usuarios: async () => { consultouRD = true; return []; },
    })).rejects.toThrow("CONTAGENS_TRAVA_AQUISICAO_FALHOU");
    expect(consultouRD).toBe(false);
  });

  it("contatos: falha da RPC de liberação não retorna sucesso silencioso", async () => {
    await expect(carregarContatosDoEspelho(env, {
      db: bancoComFalhaRpc("integracao_liberar_trava", { data: null, error: { code: "DB_FAILURE" } }),
      pagina: async () => [],
    })).rejects.toThrow("ESPELHO_CONTATOS_TRAVA_LIBERACAO_FALHOU");
  });

  it("contagens: falha da RPC de liberação não retorna sucesso silencioso", async () => {
    await expect(avancarContagens(env, {
      db: bancoComFalhaRpc("integracao_liberar_trava", { data: null, error: { code: "DB_FAILURE" } }),
      funis: async () => ["f".repeat(24)], usuarios: async () => [],
      pagina: async () => [], paginaContatos: async () => [], espelhoVazio: async () => true,
    })).rejects.toThrow("CONTAGENS_TRAVA_LIBERACAO_FALHOU");
  });

  it("limpeza do espelho: falha do DELETE das negociações impede limpar contatos", async () => {
    const simulado = bancoComFalhaDelete("crm_rd_negociacoes");
    await expect(limparEspelho(simulado.db, "2026-01-01T00:00:00Z", { contatos: true }))
      .rejects.toThrow("ESPELHO_LIMPEZA_NEGOCIACOES_FALHOU");
    expect(simulado.contatosAcessados()).toBe(false);
  });

  it("limpeza do espelho: falha do DELETE de contatos impede confirmação de conclusão", async () => {
    const simulado = bancoComFalhaDelete("crm_rd_contatos");
    await expect(limparEspelho(simulado.db, "2026-01-01T00:00:00Z", { contatos: true }))
      .rejects.toThrow("ESPELHO_LIMPEZA_CONTATOS_FALHOU");
    expect(simulado.contatosAcessados()).toBe(true);
  });

});
