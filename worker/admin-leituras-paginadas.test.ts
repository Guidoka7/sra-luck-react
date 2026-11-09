import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SL-08: leituras agregadas do Admin não podem parar nas primeiras 1.000
 * linhas. O banco falso abaixo imita o PostgREST: aplica filtros e ordenação
 * e corta toda resposta em `max_rows` (1.000), com ou sem `range`/`limit`.
 */
const fake = vi.hoisted(() => {
  const MAX_ROWS = 1000;
  const tabelas: Record<string, Record<string, unknown>[]> = {};
  const consultas: { tabela: string; ordem: string[]; de: number | null; ate: number | null }[] = [];
  function from(tabela: string) {
    const filtros: ((linha: Record<string, unknown>) => boolean)[] = [];
    const ordem: { coluna: string; ascending: boolean }[] = [];
    let de: number | null = null;
    let ate: number | null = null;
    let limite: number | null = null;
    const q: any = {
      select: () => q,
      eq: (coluna: string, valor: unknown) => { filtros.push((l) => l[coluna] === valor); return q; },
      in: (coluna: string, valores: unknown[]) => { filtros.push((l) => valores.includes(l[coluna])); return q; },
      not: () => q,
      order: (coluna: string, opcoes?: { ascending?: boolean }) => { ordem.push({ coluna, ascending: opcoes?.ascending ?? true }); return q; },
      range: (a: number, b: number) => { de = a; ate = b; return q; },
      limit: (n: number) => { limite = n; return q; },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
        consultas.push({ tabela, ordem: ordem.map((o) => `${o.coluna}.${o.ascending ? "asc" : "desc"}`), de, ate });
        const linhas = (tabelas[tabela] ?? []).filter((l) => filtros.every((f) => f(l))).sort((a, b) => {
          for (const o of ordem) {
            const va = String(a[o.coluna] ?? ""), vb = String(b[o.coluna] ?? "");
            if (va !== vb) return (va < vb ? -1 : 1) * (o.ascending ? 1 : -1);
          }
          return 0;
        });
        const inicio = de ?? 0;
        const fim = Math.min(ate === null ? Infinity : ate + 1, limite === null ? Infinity : inicio + limite, inicio + MAX_ROWS);
        return Promise.resolve({ data: linhas.slice(inicio, fim), error: null }).then(resolve, reject);
      },
    };
    return q;
  }
  return { tabelas, consultas, from };
});

vi.mock("./supabase", () => ({ createServiceSupabaseClient: () => ({ from: fake.from }) }));
vi.mock("./session", () => ({ ADMIN_COOKIE_NAME: "admin_session", getCookie: () => "sessao", verificarTokenAdmin: async () => ({ adminId: "equipe-teste" }) }));
vi.mock("./admin-auth", () => ({
  PERMISSOES_ADMIN: new Proxy({}, { get: (_alvo, chave) => String(chave) }),
  buscarColaboradorAdminAtivo: async () => ({ id: "equipe-teste" }),
  temPermissaoAdmin: () => true,
}));

import { adminApi } from "./admin-api";
import { adminFinanceiro } from "./admin-financeiro";

const env = { CLIENTE_SESSION_SECRET: "segredo-de-teste" } as any;
const get = (caminho: string) => new Request(`https://teste.invalid${caminho}`);
const id = (prefixo: string, i: number) => `${prefixo}${String(i).padStart(5, "0")}`;

beforeEach(() => {
  for (const tabela of Object.keys(fake.tabelas)) delete fake.tabelas[tabela];
  fake.consultas.length = 0;
});

describe("GET /api/admin/boletos (Previsões)", () => {
  it("lê todas as parcelas em páginas, com desempate por id e filtros preservados", async () => {
    // Parcelas do mesmo INSERT compartilham o created_at.
    fake.tabelas.boletos = Array.from({ length: 2500 }, (_, i) => ({
      id: id("b", i), cliente_id: "cliente-1", valor: "100.50", status: i % 2 ? "pago" : "nao_pago", created_at: "2026-10-01T12:00:00Z",
    }));

    const todas = await (await adminApi(get("/api/admin/boletos"), env))!.json() as any;
    expect(todas.boletos).toHaveLength(2500);
    expect(new Set(todas.boletos.map((b: any) => b.id)).size).toBe(2500);
    expect(todas.boletos[0].valor).toBe(100.5);
    expect(todas.truncado).toBe(false);
    expect(fake.consultas.map((c) => [c.ordem.join(","), c.de, c.ate])).toEqual([
      ["created_at.desc,id.asc", 0, 999],
      ["created_at.desc,id.asc", 1000, 1999],
      ["created_at.desc,id.asc", 2000, 2999],
    ]);

    fake.consultas.length = 0;
    const abertas = await (await adminApi(get("/api/admin/boletos?status=nao_pago"), env))!.json() as any;
    expect(abertas.boletos).toHaveLength(1250);
    expect(abertas.boletos.every((b: any) => b.status === "nao_pago")).toBe(true);
    expect(fake.consultas).toHaveLength(2);
  });
});

describe("Financeiro: indicadores além das 1.000 parcelas mais antigas", () => {
  it("o mês corrente entra no resumo mesmo com mais de 1.000 vencimentos anteriores", async () => {
    const cliente = { id: "cliente-1", nome_completo: "Cliente Teste", taxa_administrativa_percentual: 10, valor_contrato: 1000, quantidade_parcelas: 10 };
    fake.tabelas.boletos_todos = [
      ...Array.from({ length: 1200 }, (_, i) => ({ id: id("antiga", i), cliente_id: "cliente-1", numero_parcela: i + 1, total_parcelas: 1500, valor: 100, data_vencimento: "2025-01-10", status: "pago", arquivada: false, clientes: cliente })),
      ...Array.from({ length: 300 }, (_, i) => ({ id: id("atual", i), cliente_id: "cliente-1", numero_parcela: 1201 + i, total_parcelas: 1500, valor: 100, data_vencimento: "2026-11-15", status: "nao_pago", arquivada: false, clientes: cliente })),
    ];
    fake.tabelas.financeiro_recebimentos = [];

    const resposta = await adminFinanceiro(get("/api/admin/financeiro/resumo?inicio=2026-11-01&fim=2026-11-30"), env);
    expect(resposta?.status).toBe(200);
    const resumo = await resposta!.json() as any;
    expect(resumo.kpis.aReceber).toBe(30000);
    expect(resumo.truncado).toBe(false);
    const ordemBoletos = fake.consultas.filter((c) => c.tabela === "boletos_todos").map((c) => c.ordem.join(","));
    expect(new Set(ordemBoletos)).toEqual(new Set(["data_vencimento.asc,id.asc"]));
  });
});
