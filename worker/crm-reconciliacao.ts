/**
 * Auditoria de evidências RD -> Sra. Luck; funções puras, sem escrita ou leitura
 * de contatos. A reconciliação de UMA página não prova paridade global.
 */
import { filtroPorFechamento } from "./crm-fechamento";

type Json = Record<string, any>;
export type VendaReconcil = {
  rd_station_id: string; cliente_id?: string | null; status?: string | null; tipo_agendamento_crm?: string | null;
  rd_updated_at?: string | null; rd_excluido_em?: string | null;
};
export type RevisaoReconcil = { external_id: string; resultado: string; revisado_em?: string | null };
export type Categoria = "presente" | "pendente_cadastro" | "ausente" | "pendente_revisao"
  | "excecao_humana" | "duplicado_local" | "divergencia_modalidade"
  | "snapshot_desatualizado" | "origem_inconsistente";
export const LIMITE_RECONCILIACAO = 100;
const RD_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SLUG = "tipo-de-agendamento-presencial-ou-online";
const SUGESTOES: Record<Categoria, string> = {
  presente: "NENHUMA", pendente_cadastro: "ACOMPANHAR_CADASTRO_DA_CLIENTE",
  ausente: "CONFERIR_FALTA_COM_RESPONSAVEL",
  pendente_revisao: "SUBMETER_PARA_REVISAO_HUMANA",
  excecao_humana: "CONFIRMAR_DECISAO_HUMANA_ANTERIOR",
  duplicado_local: "INVESTIGAR_DUPLICIDADE_LOCAL",
  divergencia_modalidade: "CONFERIR_MODALIDADE_MANUALMENTE",
  snapshot_desatualizado: "CONFERIR_DIVERGENCIA_DE_SNAPSHOT",
  origem_inconsistente: "REVISAR_FILTRO_DA_ORIGEM",
};
function id(value: unknown): string {
  const s = typeof value === "string" ? value.trim() : "";
  return RD_ID.test(s) ? s : "";
}
function modalidade(value: unknown): string | null {
  const raw = value as Json || {};
  let v: unknown;
  if (Array.isArray(raw.custom_fields)) {
    const item = raw.custom_fields.find((entry: Json) => (entry?.slug ?? entry?.custom_field?.slug) === SLUG);
    v = item?.value;
  } else v = raw.custom_fields?.[SLUG];
  if (Array.isArray(v)) v = v.length === 1 ? v[0] : null;
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return s === "presencial" || s === "online" ? s : null;
}
function dataNova(rd: unknown, local: unknown): boolean {
  const a = typeof rd === "string" ? Date.parse(rd) : NaN;
  const b = typeof local === "string" ? Date.parse(local) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) && a > b + 1000;
}
function pipelineId(deal: Json): string {
  return id(typeof deal.pipeline_id === "string" ? deal.pipeline_id : deal.pipeline?.id);
}
export function reconciliarPagina(
  funil: string, pagina: number, deals: Json[], vendasLocais: VendaReconcil[], revisoes: RevisaoReconcil[]
) {
  if (!id(funil) || !Number.isInteger(pagina) || pagina < 1 || pagina > 100 ||
      !Array.isArray(deals) || deals.length > LIMITE_RECONCILIACAO ||
      !Array.isArray(vendasLocais) || !Array.isArray(revisoes))
    throw new Error("RECONCILIACAO_ENTRADA_INVALIDA");

  const locais = new Map<string, VendaReconcil[]>(), historico = new Map<string, { pendente: boolean; decidida: boolean }>();
  for (const v of vendasLocais) {
    const k = id(v.rd_station_id);
    if (!k) continue;
    const lista = locais.get(k) ?? [];
    lista.push(v);
    locais.set(k, lista);
  }
  for (const r of revisoes) {
    const k = id(r.external_id);
    if (!k || !["duplicada", "cliente_existente", "importada_apos_revisao"].includes(r.resultado)) continue;
    const x = historico.get(k) ?? { pendente: false, decidida: false };
    if (r.revisado_em) x.decidida = true;
    else x.pendente = true;
    historico.set(k, x);
  }
  const categorias: Record<Categoria, number> = {
    presente: 0, pendente_cadastro: 0, ausente: 0, pendente_revisao: 0, excecao_humana: 0,
    duplicado_local: 0, divergencia_modalidade: 0, snapshot_desatualizado: 0, origem_inconsistente: 0,
  };
  const vistos = new Set<string>();
  const itens: { rd_id: string | null; categoria: Categoria; codigo: string; proposta: string }[] = [];
  let elegiveis = 0;
  for (const deal of deals) {
    const k = id(deal?.id);
    const consistente = !!k && !vistos.has(k) && pipelineId(deal) === funil
      && filtroPorFechamento(deal, funil, false, [{ pipelineId: funil }]) === null;
    let categoria: Categoria = "origem_inconsistente", codigo = "ORIGEM_FORA_DA_SELECAO";
    if (!k || vistos.has(k)) codigo = "IDENTIFICADOR_RD_INVALIDO_OU_REPETIDO";
    if (consistente) {
      elegiveis++;
      const correspondentes = locais.get(k) ?? [];
      const revisao = historico.get(k);
      if (correspondentes.length > 1) { categoria = "duplicado_local"; codigo = "MULTIPLAS_VENDAS_MESMO_ID_RD"; }
      else if (correspondentes.length === 1) {
        const local = correspondentes[0];
        const modalRd = modalidade(deal);
        const modalLocal = String(local.tipo_agendamento_crm ?? "").trim().toLowerCase();
        if (local.rd_excluido_em) { categoria = "snapshot_desatualizado"; codigo = "VENDA_MARCADA_EXCLUIDA"; }
        else if (modalRd && modalLocal !== modalRd) { categoria = "divergencia_modalidade"; codigo = "MODALIDADE_DIFERENTE_OU_AUSENTE"; }
        else if (dataNova(deal.updated_at, local.rd_updated_at)) { categoria = "snapshot_desatualizado"; codigo = "RD_ATUALIZADO_APOS_SNAPSHOT"; }
        else if (!local.cliente_id) { categoria = "pendente_cadastro"; codigo = "VENDA_ENCONTRADA_SEM_CLIENTE_VINCULADA"; }
        else { categoria = "presente"; codigo = "VENDA_E_CLIENTE_VINCULADAS"; }
      } else if (revisao?.decidida) { categoria = "excecao_humana"; codigo = "DECISAO_HUMANA_ANTERIOR"; }
      else if (revisao?.pendente) { categoria = "pendente_revisao"; codigo = "AGUARDANDO_DECISAO_HUMANA"; }
      else { categoria = "ausente"; codigo = "SEM_VENDA_OU_REVISAO_LOCAL"; }
    }
    if (k) vistos.add(k);
    categorias[categoria]++;
    itens.push({ rd_id: k || null, categoria, codigo, proposta: SUGESTOES[categoria] });
  }
  return {
    funil, pagina, lidos: deals.length, elegiveis, categorias, itens,
    possivel_proxima_pagina: deals.length === LIMITE_RECONCILIACAO,
    paridade_global_comprovada: false, somente_leitura: true,
    criterio: "closed_at preenchido e tipo-de-agendamento-presencial-ou-online em Presencial/Online",
  };
}
