/**
 * Ordem estável no banco ANTES da paginação das vendas do CRM.
 * O fechamento REAL é rd_snapshot.closed_at. Não usar data_venda como fallback,
 * pois há dados históricos com datas distintas.
 * Sem recalcular, reler ou alterar qualquer registro.
 */
export type OrdenacaoNovasVendas = "fechamento_asc" | "fechamento_desc" | "recent" | "old" | "az" | "za";
export function planoOrdenacaoNovasVendas(modo: string | null): { coluna: "rd_snapshot->>closed_at" | "created_at" | "nome_completo"; ascending: boolean } {
  switch (modo) {
    case "fechamento_desc": return { coluna: "rd_snapshot->>closed_at", ascending: false };
    case "recent": return { coluna: "created_at", ascending: false };
    case "old": return { coluna: "created_at", ascending: true };
    case "az": return { coluna: "nome_completo", ascending: true };
    case "za": return { coluna: "nome_completo", ascending: false };
    case "fechamento_asc":
    default: return { coluna: "rd_snapshot->>closed_at", ascending: true };
  }
}
