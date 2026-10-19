import type { ConfigCrm } from "./integracoes-registro";
import { chaveCpf, chaveTelefone } from "./crm-chaves";
import { temTipoAgendamento } from "./crm-fechamento";
import { vendaComFechamento } from "./nova-venda-fechamento";
import type { createServiceSupabaseClient } from "./supabase";

type Row = Record<string, any>;
const FRESH = 26 * 3600_000;

/** Apenas evidências locais; não transforma contagens em prova de paridade com o RD. */
export function auditarEspecialistas(config: ConfigCrm, vendas: Row[], negocios: Row[], contatos: Row[], agora = new Date()) {
  const permitidos = new Set(config.funis.length ? config.funis.map(f => f.pipelineId) : config.pipelineId ? [config.pipelineId] : []);
  const permitido = (uf: unknown) => config.todosFunis || permitidos.has(String(uf ?? ""));
  const locais = vendas.filter(v => v.rd_station_id && !v.rd_excluido_em);
  const porContato = new Map<string, Row[]>(), contatosPorTelefone = new Map<string, Set<string>>();
  for (const n of negocios) for (const id of Array.isArray(n.contact_ids) ? n.contact_ids : []) {
    const lista = porContato.get(id) ?? []; lista.push(n); porContato.set(id, lista);
  }
  for (const c of contatos) for (const bruto of Array.isArray(c.telefones) ? c.telefones : []) {
    const telefone = chaveTelefone(bruto); if (!telefone) continue;
    const ids = contatosPorTelefone.get(telefone) ?? new Set(); ids.add(c.id); contatosPorTelefone.set(telefone, ids);
  }
  const ambiguas = new Set<string>(), cpfs = new Map<string, Set<string>>(), clientes = new Map<string, Set<string>>();
  let preferidos = 0, conflitosExcluidos = 0, divergencias = 0;
  for (const v of locais) {
    const telefone = chaveTelefone(v.telefone), cpf = chaveCpf(v.cpf);
    if (telefone && cpf) { const ids = cpfs.get(telefone) ?? new Set(); ids.add(cpf); cpfs.set(telefone, ids); }
    const idsContato = new Set<string>(v.rd_contact_id ? [v.rd_contact_id] : []);
    if (telefone) for (const id of contatosPorTelefone.get(telefone) ?? []) idsContato.add(id);
    const vendidos = new Map<string, Row>();
    for (const id of idsContato) for (const d of porContato.get(id) ?? []) if (d.status === "won") vendidos.set(d.id, d);
    if (vendidos.size > 1) ambiguas.add(telefone ?? String(v.rd_contact_id ?? v.id));
    if (v.rd_status === "lost") {
      if ([...vendidos.values()].some(d => permitido(d.pipeline_id))) preferidos++;
      if ([...vendidos.values()].some(d => !permitido(d.pipeline_id))) conflitosExcluidos++;
    }
    if (v.rd_snapshot?.id && String(v.rd_snapshot.id) !== v.rd_station_id) divergencias++;
    if (v.cliente_id) { const ids = clientes.get(v.cliente_id) ?? new Set(); ids.add(v.rd_station_id); clientes.set(v.cliente_id, ids); }
  }
  for (const [telefone, ids] of cpfs) if (ids.size > 1) ambiguas.add(telefone);
  divergencias += [...clientes.values()].filter(ids => ids.size > 1).length;
  // A data de consulta não renova a idade dos snapshots que fundamentam a análise.
  const instantes = [...negocios.map(n => n.vista_em), ...contatos.map(c => c.visto_em), ...locais.map(v => v.sincronizado_rd_em)].map(x => Date.parse(String(x ?? "")));
  const timestampsValidos = instantes.length > 0 && instantes.every(Number.isFinite);
  const evidencia = timestampsValidos ? instantes.reduce((min, x) => Math.min(min, x), Infinity) : NaN;
  const completa = !!negocios.length && !!contatos.length && (config.todosFunis || permitidos.size > 0)
    && Number.isFinite(evidencia) && instantes.every(t => t <= agora.getTime() + 300_000 && agora.getTime() - t <= FRESH);
  return {
    version: 1, verificado_em: agora.toISOString(), evidencia_em: Number.isFinite(evidencia) ? new Date(evidencia).toISOString() : null,
    escopo: "espelho_local", completa,
    metricas: {
      funis_excluidos_importados: config.todosFunis || permitidos.size ? locais.filter(v => !permitido(v.rd_pipeline_id)).length : null,
      identidades_ambiguas: negocios.length && contatos.length ? ambiguas.size : null,
      perdidos_preferidos_com_venda: negocios.length && contatos.length ? preferidos : null,
      vendas_excluidas_em_conflito: negocios.length && contatos.length ? conflitosExcluidos : null,
      sem_fechamento: locais.filter(v => !vendaComFechamento(v).data_fechamento_contrato).length,
      sem_modalidade: locais.filter(v => !temTipoAgendamento(v.rd_snapshot ?? {})).length,
      divergencias_vinculo: divergencias,
    },
    politica: { priorizar_vendido: true, respeitar_funis: true, exigir_fechamento: true, exigir_modalidade: true },
    limites: ["Espelho local; não comprova paridade global com RD.", "Identidade por contato e telefone normalizado; nome isolado não identifica uma cliente.", "Ausência de conflito no espelho incompleto não comprova ausência no CRM."],
  };
}

type Db = ReturnType<typeof createServiceSupabaseClient>;
async function lerTudo(db: Db, tabela: string, colunas: string) {
  const linhas: Row[] = [];
  for (let de = 0; de < 50_000; de += 1000) {
    const { data, error } = await db.from(tabela).select(colunas).order("id").range(de, de + 999);
    if (error) throw new Error("CRM_ESPECIALISTAS_FONTE_INDISPONIVEL");
    linhas.push(...(data ?? []));
    if (!data || data.length < 1000) return linhas;
  }
  throw new Error("CRM_ESPECIALISTAS_LIMITE_DE_LEITURA");
}
export async function carregarAuditoriaEspecialistas(db: Db, config: ConfigCrm) {
  const [vendas, negocios, contatos] = await Promise.all([
    lerTudo(db, "novas_vendas", "id,rd_station_id,rd_status,rd_contact_id,rd_pipeline_id,rd_excluido_em,cliente_id,telefone,cpf,rd_snapshot,payload_original,sincronizado_rd_em"),
    lerTudo(db, "crm_rd_negociacoes", "id,pipeline_id,status,contact_ids,vista_em"),
    lerTudo(db, "crm_rd_contatos", "id,telefones,visto_em"),
  ]);
  return auditarEspecialistas(config, vendas, negocios, contatos);
}
