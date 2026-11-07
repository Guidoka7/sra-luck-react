import { consultaPorFechamento } from "./crm-fechamento";
import { describe, expect, it } from "vitest";
import { assinaturaCrm, filtroRdql, importarCrm, passaNoFiltro, segmentosDaImportacao } from "./crm-importacao";
import { bancoFalso } from "./banco-falso.testutil";
import { PADRAO_CRM, validarConfigCrm, type ConfigCrm } from "./integracoes-registro";
import type { RdDealSnapshot } from "./rd-station-readonly";

const pipelineId = "a".repeat(24);
const config: ConfigCrm = { ...PADRAO_CRM, status: "data_fechamento", funis: [{
  pipelineId, etapas: ["b".repeat(24)], mapeamento: { ...PADRAO_CRM.mapeamento },
  filtros: [{ fonte: "deal_field:owner_id", valores: ["responsavel-antigo"] }],
}] };
const snapshot = (raw: Record<string, unknown>, status: string | null = "won", pipeline: string | null = pipelineId) =>
  ({ raw, rdPipelineId: pipeline, rdStageId: "outra-etapa", rdStatus: status } as RdDealSnapshot);

describe("importação por Data de fechamento preenchida", () => {
  it("envia os dois critérios no RDQL e mantém o segmento de cobertura", () => {
    expect(consultaPorFechamento("pipeline_id:abc status:won")).toBe('(pipeline_id:abc status:won) closed_at:>="0001-01-01 00:00:00" (@tipo-de-agendamento-presencial-ou-online:Presencial or @tipo-de-agendamento-presencial-ou-online:Online)');
    expect(consultaPorFechamento("")).toBe('closed_at:>="0001-01-01 00:00:00" (@tipo-de-agendamento-presencial-ou-online:Presencial or @tipo-de-agendamento-presencial-ou-online:Online)');
  });
  it("não remove filtros nem reinicia a página se o RD recusar a consulta direcionada", async () => {
    const cursor = { passada: "passada-salva", iniciadaEm: "2026-10-15T12:00:00Z", concluidaEm: null,
      assinatura: assinaturaCrm(config), segmentos: [`pipeline_id:${pipelineId}`], indice: 0,
      desde: "2026-03-01 00:00:00", pagina: 3, tentativas: 0, lidas: 77, execucoes: 2 };
    const { db, tabela } = bancoFalso({ integracao_catalogos: [{ provedor: "rd_station", chave: "crm_importacao_progresso", dados: cursor }] });
    let chamadas = 0;
    const r = await importarCrm({} as never, { origem: "manual", ator: "teste" }, { db, config, fontes: {
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }), deals: async () => [],
      pagina: async () => { chamadas++; throw new Error("RD_HTTP_422"); },
    } });
    expect(r.ok).toBe(false);
    expect(chamadas).toBe(1);
    expect(tabela("integracao_catalogos")[0].dados.desde).toBe("2026-03-01 00:00:00");
    expect(tabela("integracao_catalogos")[0].dados.pagina).toBe(3);
  });
  it("aceita os slugs reais com hífen sem permitir conteúdo RDQL no mapeamento", () => {
    const mapeamento = { ...PADRAO_CRM.mapeamento, vendedora: "deal:nome-da-vendedora", tipo_venda: "deal:tipo-de-agendamento-presencial-ou-online", quantidade_parcelas: "deal:quantidade-de-parcelas" };
    expect(validarConfigCrm({ ...config, mapeamento, funis: [{ ...config.funis[0], mapeamento }] }).ok).toBe(true);
    expect(validarConfigCrm({ ...config, mapeamento: { ...mapeamento, cpf: "deal:cpf status:won" } }).ok).toBe(false);
  });
  it("aceita a opção na configuração persistida", () => {
    const r = validarConfigCrm(config);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config.status).toBe("data_fechamento");
  });
  it("consulta todos os status e etapas dos funis escolhidos", () => {
    expect(filtroRdql(config)).toBe(`pipeline_id:${pipelineId}`);
    expect(segmentosDaImportacao(config)).toEqual([`pipeline_id:${pipelineId}`]);
    expect(segmentosDaImportacao({ ...config, todosFunis: true })).toEqual([]); // vedado buscar todos os funis
    expect(segmentosDaImportacao({ ...config, funis: [] })).toEqual([]);
  });
  it("exclui Inadimplentes e Vendas mesmo com fechamento e tipo preenchidos", () => {
    const elegivel = { closed_at: "2026-10-15T12:00:00Z",
      custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Online" } };
    const bloqueados = ["6a8b75848c852b0025915449", "6a7dbf8ba0fbb100297edb76"];
    for (const id of bloqueados) {
      const c = { ...config, funis: [
        ...config.funis, { ...config.funis[0], pipelineId: id },
      ] };
      expect(passaNoFiltro(snapshot(elegivel, "won", id), c)).toContain("excluído");
      expect(segmentosDaImportacao(c)).not.toContain(`pipeline_id:${id}`);
      expect(validarConfigCrm(c).ok).toBe(false);
      expect(passaNoFiltro(snapshot(elegivel, "lost", id), { ...c, todosFunis: true })).toContain("excluído");
    }
  });
  it("aceita data preenchida em qualquer status, etapa e responsável", () => {
    for (const status of ["won", "lost", "ongoing", null]) {
      expect(passaNoFiltro(snapshot({ closed_at: "2026-10-14T13:00:00Z", custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Presencial" } }, status), config)).toBe(null);
    }
  });
  it("exige o campo exato com Presencial ou Online, sem inferir pelos demais dados", () => {
    const slug = "tipo-de-agendamento-presencial-ou-online";
    for (const valor of [undefined, null, "", "   ", false, 0, "Híbrido", "não presencial", ["Online", "Presencial"], {}]) {
      expect(passaNoFiltro(snapshot({ closed_at: "2026-10-10", custom_fields: { [slug]: valor }, tipo_venda: "presencial", name: "Presencial" }), config)).toBe("Tipo de agendamento deve ser Presencial ou Online no RD.");
    }
    for (const valor of ["Presencial", "Online", " presencial ", "ONLINE", ["Online"]]) {
      expect(passaNoFiltro(snapshot({ closed_at: "2026-10-10", custom_fields: { [slug]: valor } }), config)).toBe(null);
    }
    expect(passaNoFiltro(snapshot({ closed_at: "2026-10-10", custom_fields: [{ slug, value: "Online" }] }), config)).toBe(null);
    expect(passaNoFiltro(snapshot({ closed_at: "2026-10-10", custom_fields: [{ custom_field: { slug }, value: "Presencial" }] }), config)).toBe(null);
    expect(passaNoFiltro(snapshot({ custom_fields: { [slug]: "Online" } }), config)).toBe("Data de fechamento não preenchida no RD.");
  });
  it("descarta sem modalidade antes de ler contatos e sem gravar nova venda", async () => {
    const { db, tabela } = bancoFalso();
    let contatos = 0;
    const r = await importarCrm({} as never, { origem: "manual", ator: "teste" }, { db, config, fontes: {
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }),
      deals: async () => [{ id: "c".repeat(24), pipeline_id: pipelineId, name: "Lead sem modalidade", closed_at: "2026-10-10", created_at: "2026-01-01T00:00:00Z", contact_ids: ["d".repeat(24)] }],
      contatos: async () => { contatos++; return { contatos: new Map(), falhas: new Set<string>() }; },
    } });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.criadas).toBe(0); expect(r.ignoradas).toBe(1); }
    expect(contatos).toBe(0);
    expect(tabela("novas_vendas").length).toBe(0);
  });
  it("rejeita data vazia mesmo com status ganho e sem recorrer a outras datas", () => {
    for (const closed_at of [undefined, null, "", "   ", false, 0, [], {}]) {
      expect(passaNoFiltro(snapshot({ closed_at, created_at: "2026-10-01", expected_close_date: "2026-10-20", date_closed: "2026-10-14" }), config)).toBe("Data de fechamento não preenchida no RD.");
    }
  });
  it("mantém a seleção de funis e valida a data também em todos os funis", () => {
    expect(passaNoFiltro(snapshot({ closed_at: "2026-10-14" }, "won", "outro"), config)).toBe("Fora dos funis configurados.");
    expect(passaNoFiltro(snapshot({ closed_at: "2026-10-14" }), { ...config, funis: [] })).toBe("Fora dos funis configurados.");
    expect(passaNoFiltro(snapshot({}), { ...config, todosFunis: true })).toBe("Data de fechamento não preenchida no RD.");
  });
  it("preserva os filtros anteriores quando o novo modo não está selecionado", () => {
    expect(filtroRdql({ ...config, status: "won" })).toBe(`pipeline_id:${pipelineId} stage_id:(${"b".repeat(24)}) status:won`);
    expect(passaNoFiltro(snapshot({ closed_at: "2026-10-14" }), { ...config, status: "won" })).toBe("Fora das etapas configuradas para este funil.");
  });
});

const rdId = (i: number) => i.toString(16).padStart(24, "0");
const criadoEm = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString();
describe("buscar somente negociações faltantes", () => {
  it("retoma a página e os filtros salvos sem reiniciar quando o índice local cresce", async () => {
    const segmentos = [`pipeline_id:${pipelineId} created_at:<\"2026-02-01 00:00:00\" -id:(${rdId(1)})`, `pipeline_id:${pipelineId} created_at:>=\"2026-02-01 00:00:00\" -id:(${rdId(2)})`];
    const cursor = { passada: "passada-salva", iniciadaEm: "2026-10-15T12:00:00Z", concluidaEm: null,
      assinatura: assinaturaCrm(config), segmentos, indice: 1, desde: "2026-03-01 00:00:00", pagina: 3, tentativas: 0, lidas: 77, execucoes: 2 };
    const { db } = bancoFalso({ integracao_catalogos: [{ provedor: "rd_station", chave: "crm_importacao_progresso", dados: cursor }],
      novas_vendas: [{ id: "venda", rd_station_id: rdId(3), status: "aguardando_cadastro", criado_rd: criadoEm(0) }] });
    const chamadas: unknown[] = [];
    const r = await importarCrm({} as never, { origem: "manual", ator: "teste" }, { db, config, fontes: {
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }), deals: async () => [],
      pagina: async (filtro, desde, pagina) => { chamadas.push([filtro, desde, pagina]); return []; },
    } });
    expect(r.ok).toBe(true);
    expect(chamadas).toEqual([[consultaPorFechamento(segmentos[1]), "2026-03-01 00:00:00", 3]]);
    if (r.ok) { expect(r.passada.execucoes).toBe(3); expect(r.passada.lidas).toBe(77); }
  });
  it("preserva a mesma cliente e não consulta contato/origem mesmo se o RD devolver um ID excluído", async () => {
    const venda = { id: "venda-local", rd_station_id: rdId(1), status: "aguardando_cadastro", rd_status: "won", rd_pipeline_id: pipelineId, rd_stage_id: "b".repeat(24), criado_rd: criadoEm(0), nome_completo: "Cadastro preservado", rd_snapshot: { imutavel: true } };
    const { db, tabela } = bancoFalso({ novas_vendas: [venda], integracao_catalogos: [{ provedor: "rd_station", chave: "crm_importacao_progresso", dados: {
      passada: "anterior", assinatura: "legada", iniciadaEm: "2026-10-14T13:18:44Z", concluidaEm: "2026-10-14T17:30:00Z", erros: 0, segmentos: [`pipeline_id:${pipelineId} status:won`], indice: 1, lidas: 1, execucoes: 1,
    } }] });
    const antes = JSON.stringify(tabela("novas_vendas"));
    const filtros: string[] = [];
    let consultasExtras = 0;
    const fontes = {
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }),
      deals: async () => [],
      pagina: async (filtro: string) => { filtros.push(filtro); return [{ id: rdId(1), closed_at: "2026-10-14", pipeline_id: pipelineId }]; },
      contatos: async () => { consultasExtras++; return { contatos: new Map(), falhas: new Set<string>() }; },
      dealsDosContatos: async () => { consultasExtras++; return []; },
    };
    for (let i = 0; i < 2; i++) {
      const r = await importarCrm({} as never, { origem: "manual", ator: "teste" }, { db, config, fontes });
      expect(r.ok).toBe(true);
      if (r.ok) { expect(r.criadas).toBe(0); expect(r.atualizadas).toBe(0); expect(r.jaImportadasSemLeitura).toBe(1); }
    }
    expect(consultasExtras).toBe(0);
    expect(filtros.every((f) => !f.includes("-id:"))).toBe(true);
    expect(filtros[0]).toBe(consultaPorFechamento(`pipeline_id:${pipelineId} status:(lost,ongoing)`));
    expect(JSON.stringify(tabela("novas_vendas"))).toBe(antes);
    expect(tabela("integracao_importacao_itens").length).toBe(0);
  });
});
