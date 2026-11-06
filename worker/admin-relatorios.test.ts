import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { REPORT_CATALOG, moeda, dataBr, dentroPeriodo, combinaBusca, executarRelatorio, gerarPdfBuffer, gerarXlsxBuffer } from "./admin-relatorios";
import { calcularPrazoCirurgicoComAjuste } from "./surgery-release";

/** Banco falso mínimo: registra o select de cada tabela e devolve as linhas dentro do range pedido. */
function bancoFalso(tabelas: Record<string, Record<string, unknown>[]>) {
  const selects: Record<string, string> = {};
  const from = (tabela: string) => {
    let de = 0;
    let ate = Number.POSITIVE_INFINITY;
    const q: any = {
      select: (colunas: string) => { selects[tabela] = colunas; return q; },
      order: () => q,
      range: (a: number, b: number) => { de = a; ate = b; return q; },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve({ data: (tabelas[tabela] ?? []).slice(de, ate + 1), error: null }).then(resolve, reject),
    };
    return q;
  };
  return { db: { from } as any, selects };
}

/** Colunas de primeiro nível de um select do PostgREST (ignora relações embutidas). */
const colunasDoSelect = (select: string) => select.replace(/\w+\([^)]*\)/g, "").split(",").map((c) => c.trim()).filter(Boolean);

describe("catálogo de relatórios (Fase 10)", () => {
  it("cobre os 7 módulos do ZIP com ids únicos", () => {
    const modulos = new Set(REPORT_CATALOG.map((r) => r.modulo));
    expect(modulos).toEqual(new Set(["clientes", "financeiro", "agenda", "previsoes", "operacao", "equipe", "integracoes"]));
    const ids = REPORT_CATALOG.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("nenhum relatório tem nome ou descrição vazios", () => {
    for (const r of REPORT_CATALOG) {
      expect(r.nome.trim().length).toBeGreaterThan(0);
      expect(r.desc.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("helpers de formatação e filtro", () => {
  it("moeda formata em pt-BR/BRL", () => {
    expect(moeda(1234.5)).toContain("1.234,50");
    expect(moeda(null)).toContain("0,00");
  });

  it("dataBr converte ISO para dd/mm/yyyy", () => {
    expect(dataBr("2026-10-05")).toBe("05/10/2026");
    expect(dataBr(null)).toBe("—");
  });

  it("dentroPeriodo respeita início e fim, e trata data nula sem filtro como dentro", () => {
    expect(dentroPeriodo("2026-10-05", { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" })).toBe(true);
    expect(dentroPeriodo("2026-09-30", { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" })).toBe(false);
    expect(dentroPeriodo(null, {})).toBe(true);
    expect(dentroPeriodo(null, { periodoInicio: "2026-10-01" })).toBe(false);
  });

  it("combinaBusca é case-insensitive e aceita busca vazia", () => {
    expect(combinaBusca(["Maria Eduarda"], { busca: "eduarda" })).toBe(true);
    expect(combinaBusca(["Maria Eduarda"], { busca: "carla" })).toBe(false);
    expect(combinaBusca(["Maria Eduarda"], {})).toBe(true);
  });
});

describe("geração real de arquivo (Fase 10 — PDF e XLSX de verdade, não fictício)", () => {
  it("gera um PDF válido (assinatura %PDF) a partir de colunas e linhas reais", async () => {
    const bytes = await gerarPdfBuffer("Parcelas em aberto", "Outubro/2026", ["Cliente", "Valor"], [["Maria Eduarda", "R$ 520,83"]]);
    const assinatura = new TextDecoder().decode(bytes.slice(0, 5));
    expect(assinatura).toBe("%PDF-");
  });

  it("gera um XLSX válido que a própria SheetJS consegue reabrir com os dados corretos", () => {
    const bytes = gerarXlsxBuffer(["Cliente", "Valor"], [["Maria Eduarda", "520.83"], ["Juliana Costa", "1200.00"]]);
    const livro = XLSX.read(bytes, { type: "array" });
    const planilha = livro.Sheets[livro.SheetNames[0]];
    const linhas = XLSX.utils.sheet_to_json(planilha, { header: 1 }) as string[][];
    expect(linhas[0]).toEqual(["Cliente", "Valor"]);
    expect(linhas[1]).toEqual(["Maria Eduarda", "520.83"]);
    expect(linhas.length).toBe(3);
  });
});

describe("relatórios do prazo cirúrgico (SL-16)", () => {
  afterEach(() => { vi.useRealTimers(); });

  const termos = "2026-11-05T13:00:00.000Z";
  const custeio = "2026-11-06T12:00:00.000Z";
  const agendamento = (ajuste: number) => ({
    id: `ag-${ajuste}`, cliente_id: `cliente-${ajuste}`, status: "confirmado", termos_assinados_em: termos,
    data_cirurgia: "2026-12-01", agenda_cirurgica_prazo_ajuste_dias: ajuste,
    clientes: { nome_completo: `Cliente ${ajuste}`, cpf: "000.000.000-00", custeio_confirmado_em: custeio },
  });

  it("lê o ajuste de dias úteis da coluna real agenda_cirurgica_prazo_ajuste_dias", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-06T15:00:00.000Z"));
    const { db, selects } = bancoFalso({ agendamentos: [agendamento(0), agendamento(2)] });

    const resultado = await executarRelatorio("a8", db, {});

    expect(colunasDoSelect(selects.agendamentos)).toContain("agenda_cirurgica_prazo_ajuste_dias");
    expect(selects.agendamentos).not.toContain("prazo_cirurgico_dias_extras");
    const prazoPorCliente = Object.fromEntries(resultado.linhas.map((linha) => [linha[0], linha[3]]));
    const semAjuste = calcularPrazoCirurgicoComAjuste(termos, custeio, 0)!;
    const comAjuste = calcularPrazoCirurgicoComAjuste(termos, custeio, 2)!;
    expect(comAjuste > semAjuste).toBe(true);
    expect(prazoPorCliente).toEqual({ "Cliente 0": dataBr(semAjuste), "Cliente 2": dataBr(comAjuste) });
  });

  it("a9 lista as cirurgias agendadas", async () => {
    const { db } = bancoFalso({ agendamentos: [agendamento(0), { ...agendamento(1), data_cirurgia: null }] });
    const resultado = await executarRelatorio("a9", db, {});
    expect(resultado.linhas).toEqual([["Cliente 0", "000.000.000-00", "01/12/2026"]]);
  });

  it("toda coluna de agendamentos lida pelos relatórios existe em alguma migration", async () => {
    const { db, selects } = bancoFalso({});
    await executarRelatorio("a9", db, {});
    const pasta = new URL("../supabase/", import.meta.url);
    const sql = readdirSync(pasta).filter((nome) => nome.endsWith(".sql")).map((nome) => readFileSync(new URL(nome, pasta), "utf8")).join("\n");
    const ausentes = colunasDoSelect(selects.agendamentos).filter((coluna) => !new RegExp(`\\b${coluna}\\b`).test(sql));
    expect(ausentes).toEqual([]);
  });
});
