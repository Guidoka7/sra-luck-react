/**
 * Ordem estável no banco ANTES da paginação das vendas do CRM.
 * data_venda corresponde à data de fechamento recebida do RD quando preenchida.
 * Sem recalcular, reler ou alterar qualquer registro.
 */
export type OrdenacaoNovasVendas = "fechamento_asc" | "fechamento_desc" | "recent" | "old" | "az" | "za";
export function planoOrdenacaoNovasVendas(modo: string | null): { coluna: "data_venda" | "created_at" | "nome_completo"; ascending: boolean } {
  switch (modo) {
    case "fechamento_desc": return { coluna: "data_venda", ascending: false };
    case "recent": return { coluna: "created_at", ascending: false };
    case "old": return { coluna: "created_at", ascending: true };
    case "az": return { coluna: "nome_completo", ascending: true };
    case "za": return { coluna: "nome_completo", ascending: false };
    case "fechamento_asc":
    default: return { coluna: "data_venda", ascending: true };
  }
}
