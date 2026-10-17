import { describe, expect, it } from "vitest";
import { planoOrdenacaoNovasVendas } from "./ordenacao-novas-vendas";

describe("ordenação de vendas CRM no Admin, antes da paginação", () => {
  it("por padrão usa a data de fechamento da mais antiga à mais atual", () => {
    expect(planoOrdenacaoNovasVendas(null)).toEqual({ coluna: "rd_snapshot->>closed_at", ascending: true });
    expect(planoOrdenacaoNovasVendas("fechamento_asc")).toEqual({ coluna: "rd_snapshot->>closed_at", ascending: true });
  });
  it("permite inverter o fechamento sem trocar para data de sincronização", () => {
    expect(planoOrdenacaoNovasVendas("fechamento_desc")).toEqual({ coluna: "rd_snapshot->>closed_at", ascending: false });
  });
  it("preserva explicitamente os modos de cadastro e nome", () => {
    expect(planoOrdenacaoNovasVendas("recent")).toEqual({ coluna: "created_at", ascending: false });
    expect(planoOrdenacaoNovasVendas("old")).toEqual({ coluna: "created_at", ascending: true });
    expect(planoOrdenacaoNovasVendas("az")).toEqual({ coluna: "nome_completo", ascending: true });
    expect(planoOrdenacaoNovasVendas("za")).toEqual({ coluna: "nome_completo", ascending: false });
  });
  it("não permite que texto arbitrário determine uma coluna SQL", () => {
    expect(planoOrdenacaoNovasVendas("rd_snapshot; DROP TABLE vendas")).toEqual({ coluna: "rd_snapshot->>closed_at", ascending: true });
  });
});
