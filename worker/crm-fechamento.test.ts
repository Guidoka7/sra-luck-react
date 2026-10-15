import { describe, expect, it } from "vitest";
import { filtroRdql, passaNoFiltro, segmentosDaImportacao } from "./crm-importacao";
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
