import { describe, expect, it } from "vitest";
import { LIMITE_RECONCILIACAO, reconciliarPagina } from "./crm-reconciliacao";

const funil = "f".repeat(24);
const rdId = (n: number) => n.toString(16).padStart(24, "0");
const deal = (n: number, dados: Record<string, unknown> = {}) => ({
  id: rdId(n), pipeline_id: funil, closed_at: "2026-10-10T12:00:00Z",
  updated_at: "2026-10-15T12:00:00Z",
  custom_fields: { "tipo-de-agendamento-presencial-ou-online": "Presencial" },
  name: "NOME NAO DEVE SER DEVOLVIDO", email: "privado@example.com", ...dados,
});
const venda = (n: number, dados: Record<string, unknown> = {}) => ({
  rd_station_id: rdId(n), cliente_id: "cliente-" + n, tipo_agendamento_crm: "Presencial",
  rd_updated_at: "2026-10-15T12:00:00Z", ...dados,
});
describe("reconciliação por IDs RD, sem efeitos de escrita", () => {
  it("nunca declara paridade global, nem na página vazia", () => {
    const resultado = reconciliarPagina(funil, 1, [], [], []);
    expect(resultado.paridade_global_comprovada).toBe(false);
    expect(resultado.somente_leitura).toBe(true);
    expect(resultado.itens).toEqual([]);
  });
  it("classifica um ID não importado e mostra proposta, não execução", () => {
    const r = reconciliarPagina(funil, 1, [deal(1)], [], []);
    expect(r.categorias.ausente).toBe(1);
    expect(r.itens[0].proposta).toBe("CONFERIR_FALTA_COM_RESPONSAVEL");
    expect(JSON.stringify(r)).not.toContain("privado@example.com");
    expect(JSON.stringify(r)).not.toContain("NOME NAO DEVE SER DEVOLVIDO");
  });
  it("preserva revisão pendente e decisão humana anterior", () => {
    const r = reconciliarPagina(funil, 1, [deal(1), deal(2)], [], [
      { external_id: rdId(1), resultado: "duplicada", revisado_em: null },
      { external_id: rdId(2), resultado: "cliente_existente", revisado_em: "2026-10-10T12:00:00Z" },
    ]);
    expect(r.categorias.pendente_revisao).toBe(1);
    expect(r.categorias.excecao_humana).toBe(1);
  });
  it("não confunde duplicidade por CPF com duplicidade do identificador RD", () => {
    const r = reconciliarPagina(funil, 1, [deal(1), deal(2)], [
      venda(1), venda(2), venda(2),
    ], []);
    expect(r.categorias.presente).toBe(1);
    expect(r.categorias.duplicado_local).toBe(1);
  });
  it("distingue venda importada de cliente cadastrada e vinculada", () => {
    const r = reconciliarPagina(funil, 1, [deal(1), deal(2)], [venda(1, { cliente_id: null }), venda(2)], []);
    expect(r.categorias.pendente_cadastro).toBe(1);
    expect(r.categorias.presente).toBe(1);
  });
  it("detecta modalidade divergente e versão local anterior", () => {
    const r = reconciliarPagina(funil, 1, [deal(1), deal(2)], [
      venda(1, { tipo_agendamento_crm: "Online" }),
      venda(2, { rd_updated_at: "2026-10-12T10:00:00Z" }),
    ], []);
    expect(r.categorias.divergencia_modalidade).toBe(1);
    expect(r.categorias.snapshot_desatualizado).toBe(1);
  });
  it("nunca infere elegibilidade pelo status ou por campos aproximados", () => {
    const r = reconciliarPagina(funil, 1, [
      deal(1, { closed_at: null, status: "won" }),
      deal(2, { custom_fields: { modalidade: "Presencial" } }),
      deal(3, { pipeline_id: "outro" }),
      deal(4, { status: "lost" }),
      deal(5, { status: "ongoing" }),
    ], []);
    expect(r.categorias.origem_inconsistente).toBe(3);
    expect(r.elegiveis).toBe(2);
  });
  it("conta IDs RD repetidos em uma resposta como inconsistência da fonte", () => {
    const r = reconciliarPagina(funil, 1, [deal(1), deal(1)], [], []);
    expect(r.elegiveis).toBe(1);
    expect(r.categorias.origem_inconsistente).toBe(1);
  });
  it("limita páginas/volumes, sem varredura ilimitada", () => {
    expect(() => reconciliarPagina(funil, 101, [], [], [])).toThrow();
    expect(() => reconciliarPagina(funil, 1, Array.from({ length: LIMITE_RECONCILIACAO + 1 }, (_, i) => deal(i)), [], [])).toThrow();
    expect(reconciliarPagina(funil, 1, Array.from({ length: LIMITE_RECONCILIACAO }, (_, i) => deal(i)), [], []).possivel_proxima_pagina).toBe(true);
  });
});
