import { describe, expect, it } from "vitest";
import {
  exigirLeituraCompleta,
  lerPaginas,
  lerTodasAsLinhas,
  LIMITE_LINHAS_PADRAO,
  TAMANHO_PAGINA,
  type ConsultaPaginavel,
} from "./supabase-paginacao";

type Linha = { id: number; grupo: string };
type Requisicao = { ordem: string[]; de: number; ate: number };

/**
 * Simula o PostgREST: aplica a ordenação pedida, corta cada resposta em
 * `max_rows` e devolve empates em ordem diferente a cada requisição (o
 * Postgres não garante ordem estável entre linhas empatadas).
 */
function tabelaFalsa(total: number, opcoes: { maxRows?: number; erroNaRequisicao?: number } = {}) {
  const linhas: Linha[] = Array.from({ length: total }, (_, i) => ({ id: i + 1, grupo: i % 3 === 0 ? "a" : "b" }));
  const requisicoes: Requisicao[] = [];
  const criar = (): ConsultaPaginavel<Linha> => {
    const ordem: { coluna: keyof Linha; ascending: boolean }[] = [];
    const consulta: ConsultaPaginavel<Linha> = {
      order(coluna, o) {
        ordem.push({ coluna: coluna as keyof Linha, ascending: o?.ascending ?? true });
        return consulta;
      },
      range(de, ate) {
        requisicoes.push({ ordem: ordem.map((o) => `${o.coluna}.${o.ascending ? "asc" : "desc"}`), de, ate });
        if (opcoes.erroNaRequisicao === requisicoes.length) return Promise.resolve({ data: null, error: { message: "canceling statement due to statement timeout" } });
        const deslocamento = (requisicoes.length * 7919) % Math.max(1, linhas.length);
        const embaralhadas = [...linhas.slice(deslocamento), ...linhas.slice(0, deslocamento)];
        embaralhadas.sort((a, b) => {
          for (const o of ordem) {
            if (a[o.coluna] < b[o.coluna]) return o.ascending ? -1 : 1;
            if (a[o.coluna] > b[o.coluna]) return o.ascending ? 1 : -1;
          }
          return 0;
        });
        const fim = Math.min(ate + 1, de + (opcoes.maxRows ?? 1000));
        return Promise.resolve({ data: embaralhadas.slice(de, fim), error: null });
      },
    };
    return consulta;
  };
  return { criar, requisicoes };
}

const ids = (linhas: Linha[]) => linhas.map((l) => l.id);

describe("paginação compartilhada do Supabase (SL-08)", () => {
  it("usa páginas do tamanho do max_rows do PostgREST e teto de 100 mil linhas", () => {
    expect(TAMANHO_PAGINA).toBe(1000);
    expect(LIMITE_LINHAS_PADRAO).toBe(100_000);
  });

  it("lê uma tabela menor que uma página com uma única requisição", async () => {
    const tabela = tabelaFalsa(42);
    const leitura = await lerTodasAsLinhas(tabela.criar);
    expect(leitura).toMatchObject({ error: null, truncado: false });
    expect(ids(leitura.data)).toEqual(Array.from({ length: 42 }, (_, i) => i + 1));
    expect(tabela.requisicoes).toEqual([{ ordem: ["id.asc"], de: 0, ate: 999 }]);
  });

  it("junta várias páginas sem perder nem repetir linhas além das primeiras 1.000", async () => {
    const tabela = tabelaFalsa(2500);
    const leitura = await lerTodasAsLinhas(tabela.criar);
    expect(leitura.truncado).toBe(false);
    expect(leitura.data).toHaveLength(2500);
    expect(new Set(ids(leitura.data)).size).toBe(2500);
    expect(tabela.requisicoes.map(({ de, ate }) => [de, ate])).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("com total múltiplo exato do tamanho da página, confirma o fim com uma página vazia", async () => {
    const tabela = tabelaFalsa(2000);
    const leitura = await lerTodasAsLinhas(tabela.criar);
    expect(leitura).toMatchObject({ error: null, truncado: false });
    expect(leitura.data).toHaveLength(2000);
    expect(tabela.requisicoes).toHaveLength(3);
  });

  it("desempata a ordenação principal pela chave única para não repetir nem pular linhas empatadas", async () => {
    const tabela = tabelaFalsa(2500);
    const leitura = await lerTodasAsLinhas(() => tabela.criar().order("grupo", { ascending: true }));
    expect(tabela.requisicoes.every((r) => r.ordem.join(",") === "grupo.asc,id.asc")).toBe(true);
    expect(new Set(ids(leitura.data)).size).toBe(2500);
    expect(leitura.data.slice(0, 834).every((l) => l.grupo === "a")).toBe(true);
  });

  it("aceita outra chave única e direção de desempate", async () => {
    const tabela = tabelaFalsa(3);
    await lerTodasAsLinhas(tabela.criar, { chaveUnica: "grupo", chaveUnicaAscendente: false });
    expect(tabela.requisicoes[0].ordem).toEqual(["grupo.desc"]);
  });

  it("erro no meio da leitura interrompe as páginas e não devolve dados parciais", async () => {
    const tabela = tabelaFalsa(2500, { erroNaRequisicao: 2 });
    const leitura = await lerTodasAsLinhas(tabela.criar);
    expect(leitura.data).toEqual([]);
    expect(leitura.error).toEqual({ message: "canceling statement due to statement timeout" });
    expect(leitura.truncado).toBe(false);
    expect(tabela.requisicoes).toHaveLength(2);
    expect(() => exigirLeituraCompleta(leitura, "Parcelas")).toThrow("Parcelas: canceling statement due to statement timeout");
  });

  it("ao passar do teto, marca truncado e devolve só as linhas permitidas", async () => {
    const tabela = tabelaFalsa(30);
    const leitura = await lerTodasAsLinhas(tabela.criar, { tamanhoPagina: 10, limite: 25 });
    expect(leitura.truncado).toBe(true);
    expect(ids(leitura.data)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    // A última requisição pede só até a linha sentinela (índice 25).
    expect(tabela.requisicoes.map(({ de, ate }) => [de, ate])).toEqual([[0, 9], [10, 19], [20, 25]]);
    expect(() => exigirLeituraCompleta(leitura, "Relatório")).toThrow("limite operacional");
  });

  it("exatamente no teto não é truncado", async () => {
    const tabela = tabelaFalsa(25);
    const leitura = await lerTodasAsLinhas(tabela.criar, { tamanhoPagina: 10, limite: 25 });
    expect(leitura).toMatchObject({ error: null, truncado: false });
    expect(leitura.data).toHaveLength(25);
    expect(exigirLeituraCompleta(leitura, "Relatório")).toHaveLength(25);
  });

  it("para no teto padrão mesmo quando a fonte nunca termina", async () => {
    let chamadas = 0;
    const leitura = await lerPaginas<number>(async (de, ate) => {
      chamadas++;
      return { data: Array.from({ length: ate - de + 1 }, (_, i) => de + i), error: null };
    });
    expect(leitura.truncado).toBe(true);
    expect(leitura.data).toHaveLength(LIMITE_LINHAS_PADRAO);
    expect(chamadas).toBe(LIMITE_LINHAS_PADRAO / TAMANHO_PAGINA + 1);
  });

  it("aceita loader próprio (ex.: fallback de coluna) com data nula como página vazia", async () => {
    const leitura = await lerPaginas<Linha>(async () => ({ data: null, error: null }));
    expect(leitura).toEqual({ data: [], error: null, truncado: false });
  });
});
