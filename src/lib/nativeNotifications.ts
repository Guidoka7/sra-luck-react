/**
 * Canal de permissões do Android para a área de cliente.
 *
 * No APK de homologação o React ainda é servido do domínio HTTPS; o Android
 * expõe SraLuckNative apenas à origem oficial pelo WebViewCompat.
 * Permissão do SO != token FCM registrado. Nunca afirmar push ativo aqui.
 */
export type NativeNotificationPermission = "checking" | "prompt" | "granted" | "denied" | "unavailable";

export interface NativeNotificationState {
  permission: NativeNotificationPermission;
  deliveryConfigured: boolean;
}

type AndroidMessageBridge = { postMessage(message: string): void };

function nativeBridge(): AndroidMessageBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as Window & { SraLuckNative?: AndroidMessageBridge }).SraLuckNative;
  return typeof bridge?.postMessage === "function" ? bridge : null;
}

function sendNativeNotificationAction(action: "notifications:status" | "notifications:request" | "notifications:settings"): boolean {
  const bridge = nativeBridge();
  if (!bridge) return false;
  try {
    bridge.postMessage(action);
    return true;
  } catch {
    return false;
  }
}

export function requestNativeNotificationStatus(): boolean {
  return sendNativeNotificationAction("notifications:status");
}

export function requestNativeNotificationPermission(): boolean {
  return sendNativeNotificationAction("notifications:request");
}

export function openNativeNotificationSettings(): boolean {
  return sendNativeNotificationAction("notifications:settings");
}

export function readNativeNotificationState(event: Event): NativeNotificationState | null {
  const detail = (event as CustomEvent<Partial<NativeNotificationState>>).detail;
  if (!detail || !["checking", "prompt", "granted", "denied", "unavailable"].includes(String(detail.permission))) {
    return null;
  }
  return { permission: detail.permission!, deliveryConfigured: detail.deliveryConfigured === true };
}
