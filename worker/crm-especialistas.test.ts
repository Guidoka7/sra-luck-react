import { describe, expect, it } from "vitest";
import { auditarEspecialistas, carregarAuditoriaEspecialistas } from "./crm-especialistas";
import { PADRAO_CRM } from "./integracoes-registro";
import { bancoFalso } from "./banco-falso.testutil";

const agora = new Date("2026-10-19T14:00:00Z"), data = agora.toISOString();
const config = { ...PADRAO_CRM, pipelineId: "permitido" };
const venda = { id: "local", rd_station_id: "perdido", rd_status: "lost", rd_contact_id: "ct", rd_pipeline_id: "permitido", telefone: "61999998888", sincronizado_rd_em: data,
  rd_snapshot: { id: "perdido", closed_at: "2026-09-01", custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Online" } } };
const ct = { id: "ct", telefones: ["61999998888"], visto_em: data };
const vendido = { id: "ganho", status: "won", pipeline_id: "permitido", contact_ids: ["ct"], vista_em: data };
describe("evidências dos especialistas CRM", () => {
  it("distingue vendido elegível de vendido em funil excluído sem contornar a seleção", () => {
    const r = auditarEspecialistas(config, [venda], [vendido, { ...vendido, id: "outro", pipeline_id: "excluido" }], [ct], agora);
    expect(r.metricas).toMatchObject({ perdidos_preferidos_com_venda: 1, vendas_excluidas_em_conflito: 1, identidades_ambiguas: 1, sem_fechamento: 0, sem_modalidade: 0 });
    expect(r.completa).toBe(true);
    expect(JSON.stringify(r)).not.toContain("61999998888");
    expect(JSON.stringify(r)).not.toContain('"ct"');
  });
  it("sinaliza funil proibido, CPF conflitante, campos obrigatórios e vínculo inconsistente", () => {
    const r = auditarEspecialistas(config, [{ ...venda, cpf: "52998224725", cliente_id: "c" }, { ...venda, id: "outra", rd_station_id: "outro", rd_pipeline_id: "excluido", cpf: "12345678909", cliente_id: "c", rd_snapshot: {} }], [vendido], [ct], agora);
    expect(r.metricas).toMatchObject({ funis_excluidos_importados: 1, identidades_ambiguas: 1, sem_fechamento: 1, sem_modalidade: 1, divergencias_vinculo: 1 });
  });
  it("não declara cobertura com espelho ausente, antigo, futuro ou seleção vazia", () => {
    expect(auditarEspecialistas(config, [venda], [], [], agora)).toMatchObject({ completa: false, metricas: { perdidos_preferidos_com_venda: null } });
    for (const vista_em of ["2026-10-01", "2027-01-01", "inválida"]) expect(auditarEspecialistas(config, [venda], [{ ...vendido, vista_em }], [ct], agora).completa).toBe(false);
    expect(auditarEspecialistas({ ...config, pipelineId: null }, [venda], [vendido], [ct], agora)).toMatchObject({ completa: false, metricas: { funis_excluidos_importados: null } });
  });
  it("usa a idade da evidência mesmo quando a consulta é recente e não inclui removidos", () => {
    const r = auditarEspecialistas(config, [{ ...venda, rd_excluido_em: data }], [{ ...vendido, vista_em: "2026-10-01T00:00:00Z" }], [ct], agora);
    expect(r.verificado_em).toBe(data); expect(r.evidencia_em).toBe("2026-10-01T00:00:00.000Z");
    expect(r.completa).toBe(false); expect(r.metricas.perdidos_preferidos_com_venda).toBe(0);
  });
  it("falha explicitamente quando qualquer fonte não pode ser lida", async () => {
    const db = { from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: null, error: new Error("offline") }) }) }) }) };
    await expect(carregarAuditoriaEspecialistas(db as never, config)).rejects.toThrow("CRM_ESPECIALISTAS_FONTE_INDISPONIVEL");
    const f = bancoFalso({ novas_vendas: [venda], crm_rd_negociacoes: [vendido], crm_rd_contatos: [ct] });
    expect((await carregarAuditoriaEspecialistas(f.db, config)).version).toBe(1);
  });
});
