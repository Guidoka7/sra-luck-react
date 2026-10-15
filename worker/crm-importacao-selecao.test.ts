import { describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./banco-falso.testutil";
import { assinaturaCrm, filtrosRdql, importarCrm, passaNoFiltro } from "./crm-importacao";
import { PADRAO_CRM, validarConfigCrm, type ConfigCrm } from "./integracoes-registro";
import { normalizarDealRd } from "./rd-station-readonly";
import type { Env } from "./supabase";

const A = "a".repeat(24), B = "b".repeat(24);
const config = (patch: Partial<ConfigCrm> = {}): ConfigCrm => ({ ...PADRAO_CRM, pipelineId: A, ...patch });
const deal = (id: string, patch: Record<string, unknown> = {}) => ({ id, name: `Cliente ${id}`, status: "won", pipeline_id: A, created_at: "2025-01-01T00:00:00Z", updated_at: "2025-01-01T00:00:00Z", contact_ids: [`ct-${id}`], custom_fields: {}, ...patch });
const env = {} as Env;

describe("seleção estrita e leitura incremental do CRM", () => {
  it("sem funil selecionado não consulta o RD nem cria venda", async () => {
    const { db, tabela } = bancoFalso();
    const deals = vi.fn(async () => [deal("fora")]);
    const refs = vi.fn(async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }));
    const r = await importarCrm(env, { origem: "manual", ator: "teste" }, { db, config: config({ pipelineId: null }), fontes: { deals, refs } });
    expect(r).toMatchObject({ ok: false, erro: "RD_IMPORTACAO_SELECIONE_FUNIL" });
    expect(deals).not.toHaveBeenCalled();
    expect(refs).not.toHaveBeenCalled();
    expect(tabela("novas_vendas")).toHaveLength(0);
  });

  it("ganhas, perdidas e ambas respeitam funil; leads e status ausente nunca entram", () => {
    expect(filtrosRdql(config({ status: "ambas" }))).toEqual([`pipeline_id:${A} status:(won,lost)`]);
    expect(filtrosRdql(config({ status: "lost" }))).toEqual([`pipeline_id:${A} status:lost`]);
    for (const status of ["ongoing", "paused", "", null]) {
      expect(passaNoFiltro(normalizarDealRd(deal("lead", { status, closed_at: "2026-01-01T00:00:00Z" }))!, config({ status: "ambas", todosFunis: true }))).toMatch(/não encerrada/);
    }
    expect(passaNoFiltro(normalizarDealRd(deal("ganha"))!, config())).toBeNull();
    expect(passaNoFiltro(normalizarDealRd(deal("perdida", { status: "lost" }))!, config())).toMatch(/Status lost/);
    expect(passaNoFiltro(normalizarDealRd(deal("perdida", { status: "lost" }))!, config({ status: "ambas" }))).toBeNull();
    expect(passaNoFiltro(normalizarDealRd(deal("outro", { pipeline_id: B }))!, config({ status: "ambas" }))).toMatch(/funis/);
    expect(validarConfigCrm({ status: "ongoing" }).ok).toBe(false);
    expect(validarConfigCrm({ status: "qualquer" })).toMatchObject({ ok: true, config: { status: "ambas" } });
  });

  it("não busca contatos das negociações fora da seleção, mesmo se a API devolver leads", async () => {
    const { db, tabela } = bancoFalso();
    const contatos = vi.fn(async () => ({ contatos: new Map(), falhas: new Set<string>() }));
    await importarCrm(env, { origem: "manual", ator: "teste" }, { db, config: config(), fontes: {
      deals: async () => [deal("lead", { status: "ongoing" }), deal("outra", { pipeline_id: B })],
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }), contatos,
    } });
    expect(contatos).not.toHaveBeenCalled();
    expect(tabela("novas_vendas")).toHaveLength(0);
  });

  it("carga inicial completa; depois lê só alterações, sem reler clientes antigas nem seus contatos", async () => {
    const { db, tabela } = bancoFalso();
    const cfg = config();
    const antiga = deal("antiga");
    let dados = [antiga];
    const pedidos: string[][] = [];
    const fontes = {
      deals: async () => dados,
      refs: async () => ({ contatos: [], usuarios: [], campanhas: [], fontes: [] }),
      contatos: async (ids: string[]) => {
        pedidos.push(ids);
        return { contatos: new Map(ids.map(id => [id, { id, name: id, phones: [], emails: [] }])), falhas: new Set<string>() };
      },
    };
    const primeira = await importarCrm(env, { origem: "manual", ator: "teste" }, { db, config: cfg, fontes });
    expect(primeira).toMatchObject({ ok: true, criadas: 1, passada: { concluida: true, modo: "inicial" } });
    const semMudancas = await importarCrm(env, { origem: "agendada", ator: "teste" }, { db, config: cfg, fontes });
    expect(semMudancas).toMatchObject({ ok: true, totalRd: 0, criadas: 0, passada: { modo: "incremental", concluida: true } });
    expect(pedidos).toEqual([["ct-antiga"]]);
    dados = [antiga, deal("nova", { updated_at: new Date().toISOString(), closed_at: "2026-10-12T12:00:00Z" })];
    const nova = await importarCrm(env, { origem: "agendada", ator: "teste" }, { db, config: cfg, fontes });
    expect(nova).toMatchObject({ ok: true, totalRd: 1, criadas: 1, passada: { modo: "incremental", concluida: true } });
    expect(pedidos).toEqual([["ct-antiga"], ["ct-nova"]]);
    expect(tabela("novas_vendas").find(v => v.rd_station_id === "nova")!.data_venda).toBe("2026-10-12T12:00:00Z");
    const cursor = tabela("integracao_catalogos").find(v => v.chave === "crm_importacao_progresso")!.dados;
    expect(cursor.campoData).toBe("updated_at");
    expect(cursor.assinatura).toBe(assinaturaCrm(cfg));
    // Mudar o preenchimento exige uma conferência completa, sem depender só do texto RDQL.
    const outraConfig = config({ mapeamento: { ...cfg.mapeamento, telefone: "ignorar" } });
    expect(assinaturaCrm(outraConfig)).not.toBe(assinaturaCrm(cfg));
    const reinicio = await importarCrm(env, { origem: "manual", ator: "teste" }, { db, config: outraConfig, fontes });
    expect(reinicio).toMatchObject({ ok: true, passada: { modo: "inicial" } });
  });
});
