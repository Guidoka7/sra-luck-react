import { afterEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }));
vi.mock("posthog-js/dist/module.no-external", () => ({ default: sdk }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

describe("runtime do PostHog", () => {
  it("não inicializa em desenvolvimento ou quando desativado", async () => {
    vi.stubGlobal("window", { location: { hostname: "localhost" } });
    vi.stubEnv("PROD", false);
    const { registrarEventoPostHog } = await import("./posthog");
    registrarEventoPostHog("sra_luck_login_resultado", { resultado: "sucesso" });
    await vi.waitFor(() => expect(sdk.init).not.toHaveBeenCalled());
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_POSTHOG_ENABLED", "false");
    registrarEventoPostHog("sra_luck_login_resultado", { resultado: "sucesso" });
    await vi.waitFor(() => expect(sdk.init).not.toHaveBeenCalled());
  });
  it("inicializa uma vez, filtra os dados e evita telas duplicadas no StrictMode", async () => {
    vi.stubGlobal("window", { location: { hostname: "sra-luck-react-ruby.vercel.app" } });
    vi.stubEnv("PROD", true);
    const { registrarTelaPostHog, registrarEventoPostHog } = await import("./posthog");
    registrarTelaPostHog("/admin/clientes/123?cpf=123");
    registrarTelaPostHog("/admin/clientes/123?cpf=123");
    registrarEventoPostHog("sra_luck_login_resultado", { resultado: "sucesso", cpf: "12345678901" });
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(2));
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.capture.mock.calls[0][1]).toMatchObject({ tela: "admin_clientes", ambiente: "producao" });
    expect(sdk.capture.mock.calls[1][1]).not.toHaveProperty("cpf");
    const config = sdk.init.mock.calls[0][1];
    expect(config.before_send({ event: "$snapshot", properties: {} })).toBeNull();
    expect(config.before_send({ event: "sra_luck_tela_aberta", properties: {
      distinct_id: "12345678-1234-1234-1234-123456789abc", $current_url: "https://app?cpf=123",
    } }).properties).not.toHaveProperty("$current_url");
  });
  it("falhas do serviço não interrompem ações da aplicação", async () => {
    vi.stubGlobal("window", { location: { hostname: "sra-luck-react-ruby.vercel.app" } });
    vi.stubEnv("PROD", true);
    sdk.capture.mockImplementationOnce(() => { throw new Error("offline"); });
    const { registrarEventoPostHog } = await import("./posthog");
    expect(() => registrarEventoPostHog("sra_luck_login_resultado", { resultado: "falha" })).not.toThrow();
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(1));
  });
});
