import { etapaOperacionalValida, type DirecionamentoEtapa } from "../src/lib/etapaOperacional";
import { fluxoValido, type FluxoReal } from "../src/lib/fluxoEtapa";
import { createServiceSupabaseClient } from "./supabase";
import { exigirLeituraCompleta, lerTodasAsLinhas } from "./supabase-paginacao";

/**
 * Audit trail append-only: nenhuma coluna de contrato/parcelas/agendamentos
 * é alterada pelo direcionamento. O último evento vence, inclusive restauração.
 */
const ACAO = "direcionou_etapa_operacional";
const ENTIDADE = "clientes";
type Db = ReturnType<typeof createServiceSupabaseClient>;

export async function carregarEtapasOperacionais(db: Db, clienteIds: string[]) {
  const resultado = new Map<string, DirecionamentoEtapa | null>();
  if (!clienteIds.length) return resultado;
  // Evita IN excessivo em bases grandes; preserva os últimos registros por cliente.
  for (let i = 0; i < clienteIds.length; i += 150) {
    const lote = clienteIds.slice(i, i + 150);
    // Paginado: o `.limit(10000)` anterior era cortado em 1.000 pelo PostgREST
    // e podia esconder o único direcionamento de uma cliente (SL-08).
    const data = exigirLeituraCompleta(await lerTodasAsLinhas<any>(() => db.from("logs_alteracoes")
      .select("id,entidade_id,usuario,acao,created_at,detalhes")
      .eq("entidade", ENTIDADE)
      .eq("acao", ACAO)
      .in("entidade_id", lote)
      .order("created_at", { ascending: false }), { chaveUnicaAscendente: false }), "Direcionamentos operacionais");
    for (const log of data) {
      const id = String(log.entidade_id ?? "");
      if (!id || resultado.has(id)) continue;
      const etapa = (log.detalhes as Record<string, unknown> | null)?.etapa;
      const motivo = (log.detalhes as Record<string, unknown> | null)?.motivo;
      const fluxo = (log.detalhes as Record<string, unknown> | null)?.fluxo;
      const marcoInicial = (log.detalhes as Record<string, unknown> | null)?.marcoInicial;
      const exibicaoAgenda = (log.detalhes as Record<string, unknown> | null)?.exibicaoAgenda;
      resultado.set(id, etapaOperacionalValida(etapa) ? {
        etapa,
        ...(fluxoValido(fluxo) ? { fluxo, marcoInicial: String(marcoInicial ?? "") } : {}),
        ...(exibicaoAgenda === "mostrar" || exibicaoAgenda === "ocultar" ? { exibicaoAgenda } : {}),
        motivo: typeof motivo === "string" ? motivo : "",
        em: String(log.created_at),
        usuario: String(log.usuario),
        registroId: String(log.id),
      } : null);
    }
  }
  return resultado;
}

export async function carregarEtapaOperacional(db: Db, clienteId: string) {
  const { data, error } = await db.from("logs_alteracoes")
    .select("id,usuario,created_at,detalhes")
    .eq("entidade", ENTIDADE)
    .eq("entidade_id", clienteId)
    .eq("acao", ACAO)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1).maybeSingle();
  if (error) throw error;
  const detalhes = data?.detalhes as Record<string, unknown> | undefined;
  if (!data || !etapaOperacionalValida(detalhes?.etapa)) return null;
  return {
    etapa: detalhes.etapa,
    ...(fluxoValido(detalhes?.fluxo) ? { fluxo: detalhes.fluxo, marcoInicial: String(detalhes.marcoInicial ?? "") } : {}),
    ...(detalhes.exibicaoAgenda === "mostrar" || detalhes.exibicaoAgenda === "ocultar" ? { exibicaoAgenda: detalhes.exibicaoAgenda } : {}),
    motivo: typeof detalhes.motivo === "string" ? detalhes.motivo : "",
    em: String(data.created_at), usuario: String(data.usuario), registroId: String(data.id),
  } satisfies DirecionamentoEtapa;
}

export async function registrarEtapaOperacional(db: Db, clienteId: string, usuario: string, detalhes: {
  etapa: string | null; fluxo: FluxoReal | null; marcoInicial: string | null; exibicaoAgenda: "auto" | "mostrar" | "ocultar"; anterior: string; etapaCalculada: string; motivo: string; operacao: "direcionar" | "restaurar";
}) {
  return db.from("logs_alteracoes").insert({
    usuario, acao: ACAO, entidade: ENTIDADE, entidade_id: clienteId, detalhes,
  }).select("id").single();
}
