import { describe, expect, it } from "vitest";
import { assinaturaCrm, filtroRdql, importarCrm, passaNoFiltro, segmentosDaImportacao } from "./crm-importacao";
import { segmentosSemImportadas } from "./crm-fechamento";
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
    expect(segmentosDaImportacao({ ...config, todosFunis: true })).toEqual([""]);
    expect(segmentosDaImportacao({ ...config, funis: [] })).toEqual([]);
  });
  it("aceita data preenchida em qualquer status, etapa e responsável", () => {
    for (const status of ["won", "lost", "ongoing", null]) {
      expect(passaNoFiltro(snapshot({ closed_at: "2026-10-14T13:00:00Z" }, status), config)).toBe(null);
    }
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
/** Avalia só os operadores usados pelo plano de exclusão, para verificar cobertura das janelas. */
function corresponde(filtro: string, id: string, criado: string) {
  const data = criado.slice(0, 19).replace("T", " ");
  const inicio = /created_at:>=\"([^\"]+)\"/.exec(filtro)?.[1];
  const fim = /created_at:<\"([^\"]+)\"/.exec(filtro)?.[1];
  const ids = /-id:\(([^)]+)\)/.exec(filtro)?.[1].split(",") ?? [];
  return (!inicio || data >= inicio) && (!fim || data < fim) && !ids.includes(id);
}

describe("buscar somente negociações faltantes", () => {
  it("exclui os IDs na consulta RD, sem consultar novamente os registros conhecidos", () => {
    const resultado = segmentosSemImportadas([`pipeline_id:${pipelineId}`], [{ id: rdId(1), criadoEm: criadoEm(0) }]);
    expect(resultado).toEqual([`pipeline_id:${pipelineId} -id:(${rdId(1)})`]);
  });
  it("divide por janelas disjuntas sem voltar a incluir os outros lotes de IDs", () => {
    const conhecidas = Array.from({ length: 250 }, (_, i) => ({ id: rdId(i + 1), criadoEm: criadoEm(i) }));
    const janelas = segmentosSemImportadas([""], conhecidas);
    expect(janelas.length).toBe(3);
    for (const c of conhecidas) expect(janelas.filter((j) => corresponde(j, c.id, c.criadoEm)).length).toBe(0);
    // Inclui lacunas históricas e datas depois do último registro, sem sobreposição.
    for (let i = -1; i <= 251; i++) expect(janelas.filter((j) => corresponde(j, rdId(1000 + i), criadoEm(i))).length).toBe(1);
    for (const j of janelas) expect((/-id:\(([^)]+)\)/.exec(j)?.[1].split(",").length ?? 0) <= 100).toBe(true);
  });
  it("exclui IDs sem data local em todas as janelas, sem relê-los para descobrir a data", () => {
    const conhecidas = Array.from({ length: 101 }, (_, i) => ({ id: rdId(i + 1), criadoEm: criadoEm(i) }));
    const janelas = segmentosSemImportadas([""], [...conhecidas, { id: rdId(999), criadoEm: null }]);
    for (const j of janelas) expect(j.includes(rdId(999))).toBe(true);
    expect(segmentosSemImportadas([], conhecidas)).toEqual([]);
  });
  it("interrompe com erro explícito em vez de remover a exclusão ou montar URL ilimitada", () => {
    const semData = Array.from({ length: 101 }, (_, i) => ({ id: rdId(i + 1), criadoEm: null }));
    expect(() => segmentosSemImportadas([""], semData)).toThrow("RD_IMPORTACAO_EXCLUSAO_SEM_DATA_LIMITE");
    expect(() => segmentosSemImportadas([""], semData.map((n) => ({ ...n, criadoEm: criadoEm(0) })))).toThrow("RD_IMPORTACAO_EXCLUSAO_MESMO_SEGUNDO_LIMITE");
  });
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
    expect(chamadas).toEqual([[segmentos[1], "2026-03-01 00:00:00", 3]]);
    if (r.ok) { expect(r.passada.execucoes).toBe(3); expect(r.passada.lidas).toBe(77); }
  });
  it("preserva a mesma cliente e não consulta contato/origem mesmo se o RD devolver um ID excluído", async () => {
    const venda = { id: "venda-local", rd_station_id: rdId(1), status: "aguardando_cadastro", criado_rd: criadoEm(0), nome_completo: "Cadastro preservado", rd_snapshot: { imutavel: true } };
    const { db, tabela } = bancoFalso({ novas_vendas: [venda] });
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
    expect(filtros.every((f) => f.includes(`-id:(${rdId(1)})`))).toBe(true);
    expect(JSON.stringify(tabela("novas_vendas"))).toBe(antes);
    expect(tabela("integracao_importacao_itens").length).toBe(0);
  });
});
