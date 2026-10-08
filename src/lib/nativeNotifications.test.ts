import { afterEach, describe, expect, it, vi } from "vitest";
import {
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
    const event = new CustomEvent("sra-luck-native-notifications", {
      detail: { permission: "granted" },
    });
    expect(readNativeNotificationState(event)).toEqual({
      permission: "granted",
      deliveryConfigured: false,
    });
  });

  it("recusa eventos de status inválidos", () => {
    const event = new CustomEvent("sra-luck-native-notifications", {
      detail: { permission: "active" },
    });
    expect(readNativeNotificationState(event)).toBeNull();
  });
});
