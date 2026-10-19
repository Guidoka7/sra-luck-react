import { describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { vendaComFechamento } from "./nova-venda-fechamento";

const contexto = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("./supabase", () => ({ createServiceSupabaseClient: () => contexto.db }));
vi.mock("./session", () => ({ getCookie: () => "token", verificarTokenAdmin: async () => ({ adminId: "admin" }) }));
vi.mock("./admin-auth", () => ({ buscarColaboradorAdminAtivo: async () => ({ id: "admin" }), temPermissaoAdmin: () => true, PERMISSOES_ADMIN: { CLIENTES_EDITAR: "editar" } }));
import { adminNovasVendas } from "./admin-novas-vendas";

describe("fechamento no pré-cadastro", () => {
  it("entrega o fechamento na listagem Aguardando cadastro sem o payload do CRM", async () => {
    contexto.db = bancoFalso({ novas_vendas: [{ id: "venda", rd_station_id: "rd", status: "aguardando_cadastro", cliente_id: null, rd_snapshot: { closed_at: "2026-09-20" }, payload_original: {} }] }).db;
    const res = await adminNovasVendas(new Request("https://app.test/api/admin/novas-vendas?pagina=1"), { CLIENTE_SESSION_SECRET: "test" } as never);
    expect(res?.status).toBe(200);
    const { vendas } = await res!.json() as any;
    expect(vendas[0]).toMatchObject({ data_fechamento_contrato: "2026-09-20", origem_data_fechamento: "crm" });
    expect(vendas[0]).not.toHaveProperty("rd_snapshot");
    expect(vendas[0]).not.toHaveProperty("payload_original");
  });
  it("apresenta data civil e converte timestamp no fuso operacional sem expor snapshots", () => {
    const venda = { rd_station_id: "rd", rd_snapshot: { closed_at: "2026-10-10T01:00:00Z", segredo: "interno" }, payload_original: { closed_at: "2025-01-01" } };
    expect(vendaComFechamento(venda, "2026-10-19")).toEqual({ rd_station_id: "rd", data_fechamento_contrato: "2026-10-09", origem_data_fechamento: "crm" });
    expect(vendaComFechamento({ ...venda, rd_snapshot: { closed_at: "2026-10-10" } }, "2026-10-19").data_fechamento_contrato).toBe("2026-10-10");
  });
  it("não usa criação, data_venda ou payload antigo quando snapshot atual não confirma fechamento", () => {
    for (const closed_at of [null, "", "2026-02-30", "2099-01-01", "inválida"]) {
      expect(vendaComFechamento({ rd_station_id: "rd", rd_snapshot: { closed_at }, payload_original: { closed_at: "2025-01-01" }, data_venda: "2026-10-10" }, "2026-10-19").data_fechamento_contrato).toBeNull();
    }
    expect(vendaComFechamento({ rd_station_id: "rd", rd_snapshot: {}, payload_original: { closed_at: "2026-10-10" } }, "2026-10-19").data_fechamento_contrato).toBe("2026-10-10");
  });
  it("salva a data manual ao cadastrar a cliente e retorna o valor persistido", async () => {
    const { db, tabela } = bancoFalso({ novas_vendas: [{ id: "venda", rd_station_id: "rd", cliente_id: null, nome_completo: "Cliente", tipo_venda: "online" }] });
    contexto.db = db;
    const res = await adminNovasVendas(new Request("https://app.test/api/admin/novas-vendas/venda/cadastrar", { method: "POST", body: JSON.stringify({ cpf: "52998224725", dataNascimento: "1990-01-01", dataFechamentoContrato: "2026-09-20" }) }), { CLIENTE_SESSION_SECRET: "test" } as never);
    expect(res?.status).toBe(200);
    expect((await res!.json() as any).cliente).toMatchObject({ data_fechamento_contrato: "2026-09-20", origem_data_fechamento: "admin" });
    expect(tabela("clientes")[0].data_fechamento_contrato).toBe("2026-09-20");
    expect(tabela("novas_vendas")[0].cliente_id).toBe(tabela("clientes")[0].id);
  });
  it("rejeita data inválida antes de gravar o cadastro", async () => {
    const { db, tabela } = bancoFalso({ novas_vendas: [{ id: "venda" }] }); contexto.db = db;
    for (const dataFechamentoContrato of ["2026-02-30", "2099-01-01"]) {
      const res = await adminNovasVendas(new Request("https://app.test/api/admin/novas-vendas/venda/cadastrar", { method: "POST", body: JSON.stringify({ dataFechamentoContrato }) }), { CLIENTE_SESSION_SECRET: "test" } as never);
      expect(res?.status).toBe(400);
    }
    expect(tabela("clientes")).toHaveLength(0);
  });
});
