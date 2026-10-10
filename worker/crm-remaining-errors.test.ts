import { describe, expect, it } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { importarCrm, lerProgresso } from "./crm-importacao";
import { avancarOrigemGeral, lerEstadoResolucao, lerCoberturaFunis } from "./crm-origem-geral";
import { PADRAO_CRM } from "./integracoes-registro";
import type { Env } from "./supabase";

const env = {} as Env;

// Banco sintético; nenhum endpoint real e nenhum dado de cliente.
function bancoComErro(tabela: string, operacao: "maybeSingle" | "upsert" | "range") {
  const { db } = bancoFalso();
  const original = db as unknown as {
    from: (nome: string) => Record<string, (...args: unknown[]) => any>;
    rpc: (name: string, args: unknown) => Promise<unknown>;
  };
  const mock = {
    ...original,
    from(nome: string) {
      const query = original.from(nome);
      if (nome === tabela) {
        if (operacao === "range") {
          // Conserva o encadeamento normal de filters e order; só a leitura final falha.
          query.range = () => Promise.resolve({ data: null, error: { code: "FAKE_DB_ERROR" } });
        } else {
          query[operacao] = () => Promise.resolve({
            data: null, error: { code: "FAKE_DB_ERROR" },
          });
        }
      }
      return query;
    },
  };
  return mock as never;
}

describe("falhas do RD não criam falso progresso nem sobrescrevem alterações locais", () => {
  it("importação: erro ao ler cursor não é confundido com passada nova", async () => {
    await expect(lerProgresso(bancoComErro("integracao_catalogos","maybeSingle")))
      .rejects.toThrow("RD_IMPORTACAO_CURSOR_LEITURA_FALHOU");
  });

  it("origem: erro de leitura de estado não equivale a estado vazio", async () => {
    await expect(lerEstadoResolucao(bancoComErro("integracao_catalogos","maybeSingle")))
      .rejects.toThrow("RD_ORIGEM_ESTADO_LEITURA_FALHOU");
  });

  it("origem: não gera cobertura vazia quando falha o catálogo de funis", async () => {
    await expect(lerCoberturaFunis(bancoComErro("integracao_catalogos","maybeSingle")))
      .rejects.toThrow("RD_ORIGEM_FUNIS_LEITURA_FALHOU");
  });

  it("origem: não marca resolução como concluída quando upsert recusa o cursor", async () => {
    await expect(avancarOrigemGeral(env, {
      db: bancoComErro("integracao_catalogos","upsert"),
    })).rejects.toThrow("RD_ORIGEM_ESTADO_GRAVACAO_FALHOU");
  });

  it("importação: erro de RPC não permite executar sem trava válida", async () => {
    const { db } = bancoFalso();
    const base = db as unknown as {
      from: (nome: string) => Record<string, (...args: unknown[]) => unknown>;
      rpc: (nome: string, args: unknown) => Promise<unknown>;
    };
    const invalido = { ...base, rpc: async () => ({ data: null, error: { code: "DB_UNAVAILABLE" } }) } as never;
    const r = await importarCrm(env, { origem: "manual", ator: "sistema:teste" }, { db: invalido });
    expect(r).toMatchObject({ ok: false, erro: "RD_IMPORTACAO_TRAVA_AQUISICAO_FALHOU" });
  });

  it("origem: erro de RPC não permite começar varredura sem trava válida", async () => {
    const { db } = bancoFalso();
    const base = db as unknown as {
      from: (nome: string) => Record<string, (...args: unknown[]) => unknown>;
      rpc: (nome: string, args: unknown) => Promise<unknown>;
    };
    const invalido = { ...base, rpc: async () => ({ data: null, error: { code: "DB_UNAVAILABLE" } }) } as never;
    await expect(avancarOrigemGeral(env, { db: invalido }))
      .rejects.toThrow("RD_ORIGEM_TRAVA_AQUISICAO_FALHOU");
  });
});
