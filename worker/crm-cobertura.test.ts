import { describe, expect, it } from "vitest";
import { segmentosComplementares } from "./crm-cobertura";
const p = "a".repeat(24), a = "b".repeat(24), b = "c".repeat(24);
const anterior = { iniciadaEm: "2026-10-14T13:18:44Z", concluidaEm: "2026-10-14T17:30:00Z", erros: 0, segmentos: [`pipeline_id:${p} status:won`] };
const conhecida = { status: "won", pipelineId: p, stageId: a };
describe("cobertura anterior sem NIN no ID", () => {
  it("busca status ainda não lidos e apenas alterações das ganhas já cobertas", () => {
    expect(segmentosComplementares([p], anterior, [], [conhecida])).toEqual([
      `pipeline_id:${p} status:(lost,ongoing)`, `pipeline_id:${p} status:won updated_at:>=\"2026-10-14 13:16:44\"`,
    ]);
  });
  it("inclui etapas ganhas antes não selecionadas sem reler as etapas cobertas", () => {
    const r = segmentosComplementares([p], { ...anterior, segmentos: [`pipeline_id:${p} stage_id:(${a}) status:won`] }, [{ id: p, etapas: [{ id: a }, { id: b }] }], [conhecida]);
    expect(r[2]).toBe(`pipeline_id:${p} status:won stage_id:(${b})`);
    expect(r.some((s) => s.includes("-id:"))).toBe(false);
  });
  it("não inventa cobertura após uma rodada parcial ou com erro", () => {
    expect(() => segmentosComplementares([p], { ...anterior, concluidaEm: null }, [], [conhecida])).toThrow("RD_COBERTURA_ANTERIOR_INSUFICIENTE");
    expect(() => segmentosComplementares([p], { ...anterior, erros: 1 }, [], [conhecida])).toThrow("RD_COBERTURA_ANTERIOR_INSUFICIENTE");
  });
  it("interrompe quando dados locais contradizem a cobertura comprovada", () => {
    expect(() => segmentosComplementares([p], anterior, [], [{ ...conhecida, status: "lost" }])).toThrow("RD_COBERTURA_STATUS_LOCAL_DIVERGENTE");
    expect(() => segmentosComplementares([p], { ...anterior, segmentos: [`pipeline_id:${p} stage_id:(${b}) status:won`] }, [{ id: p, etapas: [{ id: a }, { id: b }] }], [conhecida])).toThrow("RD_COBERTURA_ETAPA_LOCAL_DIVERGENTE");
  });
  it("não amplia etapas sem catálogo e permite carga inicial só sem registros conhecidos", () => {
    expect(() => segmentosComplementares([p], { ...anterior, segmentos: [`pipeline_id:${p} stage_id:(${a}) status:won`] }, [], [conhecida])).toThrow("RD_COBERTURA_CATALOGO_ETAPAS_AUSENTE");
    expect(segmentosComplementares([p], null, [], [])).toEqual([`pipeline_id:${p}`]);
  });
  it("aceita webhook novo após o marco sem admitir histórico divergente anterior", () => {
    const novo = { ...conhecida, status: "lost", updatedAt: "2026-10-15T13:22:00Z" };
    expect(segmentosComplementares([p], anterior, [], [conhecida, novo]).length).toBe(2);
    expect(() => segmentosComplementares([p], anterior, [], [{ ...novo, updatedAt: "2026-10-01T00:00:00Z" }])).toThrow("RD_COBERTURA_STATUS_LOCAL_DIVERGENTE");
  });
});
