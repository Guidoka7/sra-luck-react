import { afterEach, describe, expect, it, vi } from "vitest";
import {
  nativeFcmQaAvailable,
  requestNativeFcmQaToken,
  openNativeNotificationSettings,
  readNativeNotificationState,
  requestNativeNotificationPermission,
  requestNativeNotificationStatus,
} from "./nativeNotifications";

afterEach(() => vi.unstubAllGlobals());

describe("native notification permissions bridge", () => {
  it("retorna indisponível sem uma ponte nativa", () => {
    vi.stubGlobal("window", {});
    expect(requestNativeNotificationStatus()).toBe(false);
    expect(requestNativeNotificationPermission()).toBe(false);
    expect(openNativeNotificationSettings()).toBe(false);
  });

  it("envia apenas ações predefinidas e não dados privados", () => {
    const postMessage = vi.fn();
    vi.stubGlobal("window", { SraLuckNative: { postMessage } });
    expect(requestNativeNotificationStatus()).toBe(true);
    expect(requestNativeNotificationPermission()).toBe(true);
    expect(openNativeNotificationSettings()).toBe(true);
    expect(postMessage.mock.calls).toEqual([
      ["notifications:status"],
      ["notifications:request"],
      ["notifications:settings"],
    ]);
  });

  it("não presume recebimento FCM quando Android concedeu permissão", () => {
    const event = { detail: { permission: "granted" } } as unknown as Event;
    expect(readNativeNotificationState(event)).toEqual({
      permission: "granted",
      deliveryConfigured: false,
    });
  });

  it("recusa eventos de status inválidos", () => {
    const event = { detail: { permission: "active" } } as unknown as Event;
    expect(readNativeNotificationState(event)).toBeNull();
  });
});

describe("Android QA token access without a desktop", () => {
  const trustedOrigin = "https://sra-luck-react-ruby.vercel.app";
  const makeWindow = (origin: string, isNative = true) => {
    const win = new EventTarget() as EventTarget & {
      location: { origin: string };
      __sraLuckNativeApp: boolean;
      SraLuckNative: { postMessage: ReturnType<typeof vi.fn> };
    };
    win.location = { origin };
    win.__sraLuckNativeApp = isNative;
    win.SraLuckNative = { postMessage: vi.fn() };
    vi.stubGlobal("window", win);
    return win;
  };

  it("não disponibiliza tokens ao PWA, nem em outra origem", async () => {
    const pwa = makeWindow(trustedOrigin, false);
    expect(nativeFcmQaAvailable()).toBe(false);
    expect(await requestNativeFcmQaToken()).toBeNull();
    expect(pwa.SraLuckNative.postMessage).not.toHaveBeenCalled();

    const external = makeWindow("https://example.com", true);
    expect(nativeFcmQaAvailable()).toBe(false);
    expect(await requestNativeFcmQaToken()).toBeNull();
    expect(external.SraLuckNative.postMessage).not.toHaveBeenCalled();
  });

  it("somente solicita token via ação nativa fixa e aceita token válido", async () => {
    const win = makeWindow(trustedOrigin);
    const promise = requestNativeFcmQaToken();
    expect(win.SraLuckNative.postMessage).toHaveBeenCalledTimes(1);
    expect(win.SraLuckNative.postMessage).toHaveBeenCalledWith("push:token");
    const e = new Event("sra-luck-native-fcm-token");
    Object.defineProperty(e, "detail", { value: { token: "qaToken_1234567890123456789012345678901234567890" } });
    win.dispatchEvent(e);
    expect(await promise).toBe("qaToken_1234567890123456789012345678901234567890");
  });

  it("descarta eventos malformados e limpa o listener após o prazo", async () => {
    vi.useFakeTimers();
    try {
      const win = makeWindow(trustedOrigin);
      const promise = requestNativeFcmQaToken(1000);
      const e = new Event("sra-luck-native-fcm-token");
      Object.defineProperty(e, "detail", { value: { token: "curto" } });
      win.dispatchEvent(e);
      await vi.advanceTimersByTimeAsync(1100);
      expect(await promise).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
