import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  web: vi.fn(),
  fcm: vi.fn(),
  ios: vi.fn(),
}));
vi.mock("./web-push-sender", () => ({ enviarWebPushParaCliente: mocks.web }));
vi.mock("./android-fcm-sender", () => ({ enviarFCMParaCliente: mocks.fcm, enviarFCMParaIOS: mocks.ios }));
import { enviarPushParaClienteTodosCanais } from "./push-multicanal";

const result = (configurado: boolean, enviadas: number, erros: string[] = []) => ({
  configurado, assinaturas: enviadas, enviadas, falhas: 0, removidas: 0, erros,
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ios.mockResolvedValue(result(false, 0)); // APNs não habilitado por padrão
});

describe("push multicanal", () => {
  it("preserva Web Push quando o Firebase não foi configurado", async () => {
    mocks.web.mockResolvedValue(result(true, 1));
    mocks.fcm.mockResolvedValue(result(false, 0));
    const resultSend = await enviarPushParaClienteTodosCanais({} as never, {} as never, "cliente", { title: "Olá", body: "Mensagem" });
    expect(resultSend).toMatchObject({ configurado: true, enviadas: 1, assinaturas: 1 });
    expect(mocks.web).toHaveBeenCalledTimes(1);
    expect(mocks.fcm).toHaveBeenCalledTimes(1);
    expect(mocks.ios).toHaveBeenCalledTimes(1);
  });

  it("soma FCM e Web Push da mesma notificação, sem criar um segundo aviso", async () => {
    mocks.web.mockResolvedValue(result(true, 2));
    mocks.fcm.mockResolvedValue(result(true, 1));
    const payload = { title: "Agendamento", body: "Data confirmada", notificationId: "aviso-123" };
    const resultSend = await enviarPushParaClienteTodosCanais({} as never, {} as never, "cliente", payload);
    expect(resultSend).toMatchObject({ configurado: true, enviadas: 3, assinaturas: 3 });
    expect(mocks.web.mock.calls[0][3]).toBe(payload);
    expect(mocks.fcm.mock.calls[0][3]).toBe(payload);
    expect(mocks.ios.mock.calls[0][3]).toBe(payload);
  });

  it("FCM funciona mesmo que o canal web não tenha VAPID configurado", async () => {
    mocks.web.mockResolvedValue(result(false, 0, ["VAPID não configurado."]));
    mocks.fcm.mockResolvedValue(result(true, 1));
    const output = await enviarPushParaClienteTodosCanais({} as never, {} as never, "cliente", { title: "Aviso", body: "Teste" });
    expect(output).toMatchObject({ configurado: true, enviadas: 1, falhas: 0, erros: [] });
  });

  it("agrega entrega iOS somente quando a camada APNs estiver configurada", async () => {
    mocks.web.mockResolvedValue(result(true, 1));
    mocks.fcm.mockResolvedValue(result(true, 1));
    mocks.ios.mockResolvedValue(result(true, 2));
    const output = await enviarPushParaClienteTodosCanais({} as never, {} as never, "cliente", { title: "Aviso", body: "Teste" });
    expect(output).toMatchObject({ configurado: true, enviadas: 4, assinaturas: 4 });
  });

  it("falha de um canal não impede o envio do outro", async () => {
    mocks.web.mockRejectedValue(new Error("Web Push"));
    mocks.fcm.mockResolvedValue(result(true, 1));
    const output = await enviarPushParaClienteTodosCanais({} as never, {} as never, "cliente", { title: "Aviso", body: "Teste" });
    expect(output).toMatchObject({ enviadas: 1, falhas: 1 });
  });
});
