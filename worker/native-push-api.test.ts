import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  fcm: vi.fn(),
  from: vi.fn(),
}));
vi.mock("./session", () => ({
  getCookie: () => "",
  verificarTokenSessao: mocks.session,
}));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({ from: mocks.from }),
}));
vi.mock("./android-fcm-sender", () => ({ fcmHabilitado: mocks.fcm }));
import { nativePushApi } from "./android-push-api";

const env = {
  CLIENTE_SESSION_SECRET: "teste",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  SUPABASE_URL: "https://supabase.example.com",
};
const deviceKey = "12345678-1234-1234-1234-123456789012";
const request = (path: string, options?: RequestInit) =>
  new Request(`https://sra-luck-react-tan.vercel.app${path}`, options);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ clienteId: "cliente-teste" });
  mocks.fcm.mockReturnValue(true);
  mocks.from.mockImplementation(() => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          limit: async () => ({ data: [{ id: "registro-teste" }], error: null }),
        }),
      }),
    }),
  }));
});

describe("rotas de push por plataforma", () => {
  it("não captura outras rotas da API", async () => {
    expect(await nativePushApi(request("/api/cliente/session"), env)).toBeNull();
  });

  it("rejeita acesso sem sessão para iPhone", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await nativePushApi(request(`/api/cliente/push/ios/status?deviceKey=${deviceKey}`), env);
    expect(response?.status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("impede origem externa em mutações no iOS", async () => {
    const response = await nativePushApi(request("/api/cliente/push/ios/register", {
      method: "POST", headers: { Origin: "https://site-malicioso.example" },
      body: JSON.stringify({ token: "teste", deviceKey }),
    }), env);
    expect(response?.status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("separa tabela iOS e não declara APNs ativo sem homologação", async () => {
    const response = await nativePushApi(request(`/api/cliente/push/ios/status?deviceKey=${deviceKey}`), env);
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({ registered: true, deliveryConfigured: false });
    expect(mocks.from).toHaveBeenCalledWith("ios_push_tokens");
  });

  it("mantém Android funcionando sem depender da chave APNs", async () => {
    const response = await nativePushApi(request(`/api/cliente/push/android/status?deviceKey=${deviceKey}`), env);
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({ registered: true, deliveryConfigured: true });
    expect(mocks.from).toHaveBeenCalledWith("android_push_tokens");
  });

  it("só habilita status iPhone após gate APNs explícito", async () => {
    const response = await nativePushApi(request(`/api/cliente/push/ios/status?deviceKey=${deviceKey}`), {
      ...env, IOS_APNS_CONFIGURED: "true",
    });
    expect(await response?.json()).toEqual({ registered: true, deliveryConfigured: true });
  });

  it("rejeita tokens e IDs inválidos sem acessar o banco", async () => {
    const response = await nativePushApi(request("/api/cliente/push/ios/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "curto", deviceKey: "123" }),
    }), env);
    expect(response?.status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
