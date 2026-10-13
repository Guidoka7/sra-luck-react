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
});
