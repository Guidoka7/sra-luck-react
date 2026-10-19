import { hojeSaoPaulo } from "../src/lib/dataCivil";
import { dataNascimentoValida } from "./app-access";

/** Espelha sra_fechamento_crm; não usa data_venda nem payload antigo sobre snapshot atual. */
export function vendaComFechamento<T extends Record<string, unknown>>(venda: T, hoje = hojeSaoPaulo()) {
  const { rd_snapshot, payload_original, ...publica } = venda;
  const snapshot = rd_snapshot && typeof rd_snapshot === "object" && Object.keys(rd_snapshot).length
    ? rd_snapshot : payload_original;
  const raw = venda.rd_station_id && snapshot && typeof snapshot === "object"
    ? (snapshot as Record<string, unknown>).closed_at : null;
  let data: string | null = null;
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}($|T| )/.test(raw)
    && dataNascimentoValida(raw.slice(0, 10), "9999-12-31")) {
    if (raw.length === 10) data = raw;
    else {
      // Timestamps sem offset seguem UTC, como o timestamptz do banco.
      const instante = new Date(raw + (/(Z|[+-]\d{2}(:?\d{2})?)$/i.test(raw) ? "" : "Z"));
      if (Number.isFinite(instante.getTime())) data = hojeSaoPaulo(instante);
    }
  }
  if (data && !dataNascimentoValida(data, hoje)) data = null;
  return { ...publica, data_fechamento_contrato: data, origem_data_fechamento: data ? "crm" as const : null };
}
