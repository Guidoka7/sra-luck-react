import { describe, expect, it } from "vitest";
import { clientSettingsDestination } from "./clientSettingsNavigation";
describe("retorno seguro às configurações do aplicativo", () => {
  it("mantém o destino conhecido antes e depois de entrar", () => {
    const login = clientSettingsDestination("/login", "?configuracoes=app");
    expect(login).toBe("/login?configuracoes=app");
    expect(clientSettingsDestination("/agenda", new URL(login, "https://app.test").search)).toBe("/agenda?configuracoes=app");
  });
  it("descarta destinos externos, flags de preview e configurações desconhecidas", () => {
    expect(clientSettingsDestination("/agenda", "?next=https://evil.test&preview=1")).toBe("/agenda");
    expect(clientSettingsDestination("/login", "?configuracoes=https://evil.test")).toBe("/login");
    expect(clientSettingsDestination("/agenda", "?configuracoes=app&next=https://evil.test")).toBe("/agenda?configuracoes=app");
  });
  it("retém a parcela e ação autorizadas até concluir novo login", () => {
    const id = "01234567-89ab-4def-8abc-0123456789ab";
    const entrada = `?destino=parcelas&acao=pagar&parcelaId=${id}`;
    const login = clientSettingsDestination("/login", entrada);
    expect(login).toBe(`/login?destino=parcelas&parcelaId=${id}&acao=pagar`);
    expect(clientSettingsDestination("/agenda", new URL(login, "https://app.test").search))
      .toBe(`/agenda?destino=parcelas&parcelaId=${id}&acao=pagar`);
  });
  it("preserva seção mas descarta ações desconhecidas e identificadores perigosos", () => {
    expect(clientSettingsDestination("/login", "?destino=clube&next=https://evil.test")).toBe("/login?destino=clube");
    expect(clientSettingsDestination("/agenda", "?destino=parcelas&acao=pagar&parcelaId=../admin"))
      .toBe("/agenda?destino=parcelas");
    expect(clientSettingsDestination("/login", "?destino=https://evil.test&acao=pagar"))
      .toBe("/login");
  });
});
