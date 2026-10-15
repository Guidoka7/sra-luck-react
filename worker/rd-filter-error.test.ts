import { describe, expect, it } from "vitest";
import { diagnosticoFiltroRd } from "./rd-filter-error";
describe("diagnóstico seguro do filtro RD", () => {
  it("extrai o motivo técnico sem copiar outros campos", () => {
    expect(diagnosticoFiltroRd({ errors: [{ code: "invalid", field: "filter", message: "Unsupported operator", access_token: "nao-copiar" }] })).toEqual([{ codigo: "invalid", campo: "filter", mensagem: "Unsupported operator" }]);
  });
  it("remove credencial, IDs e email de mensagens do provedor", () => {
    const r = diagnosticoFiltroRd({ error: { message: "Bearer segredo-em-header id 66cc7ed1da23200019cd9403 contato teste@exemplo.com" } });
    expect(r[0].mensagem).toBe("[credencial] id [id] contato [email]");
  });
});
