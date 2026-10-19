import { describe, expect, it } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { carregarIndice, processarNegociacao, importarCrm, usarPerfilDaDuplicata } from "./crm-importacao";
import { normalizarDealRd } from "./rd-station-readonly";
import { PADRAO_CRM, type ConfigCrm } from "./integracoes-registro";

const funil = "a".repeat(24);
const config: ConfigCrm = { ...PADRAO_CRM, pipelineId: funil, status: "ambas" };
const contato = { id: "contato", name: "Cliente", phones: [{ phone: "61999998888" }], emails: [] };
const deal = (id: string, status = "won", extra = {}) => ({ id, status, name: "Cliente", pipeline_id: funil, contact_ids: ["contato"], closed_at: "2026-09-01", ...extra });
const linha = (extra = {}) => ({ id: "local", rd_station_id: "perdido", rd_status: "lost", status: "aguardando_cadastro", cliente_id: null, nome_completo: "Cliente", telefone: "61999998888", ...extra });
async function processar(db: any, indice: Awaited<ReturnType<typeof carregarIndice>>, d = deal("vendido")) {
  return processarNegociacao(db, { config, indice, deal: d, snapshot: normalizarDealRd(d, { contatos: new Map([["contato", contato]]) })!, contato, importacaoId: "execucao" });
}

describe("negócio vendido antes do perdido", () => {
  it("promove o vendido recebido em outra página sem duplicar a cliente e preserva edições locais", async () => {
    const { db, tabela } = bancoFalso({ novas_vendas: [linha({ email: "manual@exemplo.com" })], logs_alteracoes: [{ acao: "editou_venda_local_sem_sync_rd", entidade_id: "local", detalhes: { campos: ["email"] } }] });
    const indice = await carregarIndice(db);
    const r = await processar(db, indice);
    expect(r).toMatchObject({ resultado: "atualizada", nova_venda_id: "local" });
    expect(tabela("novas_vendas")).toHaveLength(1);
    expect(tabela("novas_vendas")[0]).toMatchObject({ rd_station_id: "vendido", rd_status: "won", email: "manual@exemplo.com" });
    expect(indice.vendaPorRd.has("perdido")).toBe(false);
    expect(tabela("logs_alteracoes").some(x => x.acao === "priorizou_negociacao_vendida")).toBe(true);
    expect((await processar(db, indice, deal("perdido", "lost"))).resultado).toBe("duplicada");
    expect(tabela("novas_vendas")[0].rd_station_id).toBe("vendido");
  });
  it("vendido vence perdido mais completo na mesma página", async () => {
    const { db, tabela } = bancoFalso();
    const r = await importarCrm({} as never, { origem: "manual", ator: "teste" }, { db, config, fontes: {
      deals: async () => [deal("perdido", "lost", { total_price: 9999, custom_fields: { banco: "BRB", cpf: "52998224725" } }), deal("vendido")],
      refs: async () => ({ contatos: [contato], usuarios: [], campanhas: [], fontes: [] }),
    } });
    expect(r.ok).toBe(true);
    expect(tabela("novas_vendas")).toHaveLength(1);
    expect(tabela("novas_vendas")[0].rd_station_id).toBe("vendido");
  });
  it("não contorna funil excluído, CPF conflitante ou cliente já cadastrada", async () => {
    for (const extra of [{ cliente_id: "cliente", status: "aguardando_boletos" }, { cpf: "12345678909" }]) {
      const { db, tabela } = bancoFalso({ novas_vendas: [linha(extra)], clientes: "cliente_id" in extra ? [{ id: "cliente", nome_completo: "Cliente", telefone: "61999998888" }] : [] });
      const d = deal("vendido", "won", { custom_fields: { cpf: "52998224725" } });
      expect((await processar(db, await carregarIndice(db), d)).resultado).toBe("cliente_id" in extra ? "cliente_existente" : "duplicada");
      expect(tabela("novas_vendas")[0].rd_station_id).toBe("perdido");
    }
    const { db, tabela } = bancoFalso({ novas_vendas: [linha()] });
    expect((await processar(db, await carregarIndice(db), deal("vendido", "won", { pipeline_id: "b".repeat(24) }))).resultado).toBe("ignorada");
    expect(tabela("novas_vendas")[0].rd_station_id).toBe("perdido");
  });
  it("revisão manual não permite perdido sobrescrever vendido", async () => {
    const { db, tabela } = bancoFalso({ novas_vendas: [linha({ rd_station_id: "vendido", rd_status: "won" })], integracao_importacao_itens: [{ id: "item", resultado: "duplicada", dados: { rdStatus: "lost", nome: "Perdido" }, correspondencias: [{ tipo: "venda", id: "local" }] }] });
    expect(await usarPerfilDaDuplicata(db, "item", "admin")).toMatchObject({ ok: false, status: 409 });
    expect(tabela("novas_vendas")[0].nome_completo).toBe("Cliente");
  });
  it("não troca a origem se o pré-cadastro for concluído depois da leitura do índice", async () => {
    const { db, tabela } = bancoFalso({ novas_vendas: [linha()] });
    const indice = await carregarIndice(db);
    tabela("novas_vendas")[0].cliente_id = "cliente-concorrente";
    expect((await processar(db, indice)).resultado).toBe("erro");
    expect(tabela("novas_vendas")[0].rd_station_id).toBe("perdido");
    expect(tabela("logs_alteracoes")).toHaveLength(0);
  });
});
