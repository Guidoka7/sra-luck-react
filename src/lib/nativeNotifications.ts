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

function sendNativeNotificationAction(action: "notifications:status" | "notifications:request" | "notifications:settings" | "push:token"): boolean {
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


/**
 * Diagnóstico exclusivamente do APK Android remoto de homologação.
 * Captura o token em memória por uma chamada explícita do usuário.
 * Nunca imprime, armazena ou transmite o token nesta rotina.
 */
const FCM_QA_ORIGIN = "https://sra-luck-react-ruby.vercel.app";
const FCM_TOKEN_PATTERN = /^[A-Za-z0-9_:.-]{32,4096}$/;

export function nativeFcmQaAvailable(): boolean {
  if (typeof window === "undefined") return false;
  const nativeWindow = window as Window & { __sraLuckNativeApp?: boolean };
  return nativeWindow.__sraLuckNativeApp === true &&
    window.location?.origin === FCM_QA_ORIGIN &&
    nativeBridge() !== null;
}

export function requestNativeFcmQaToken(timeoutMs = 12000): Promise<string | null> {
  if (!nativeFcmQaAvailable()) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("sra-luck-native-fcm-token", onToken);
      if (timer !== undefined) clearTimeout(timer);
      resolve(token);
    };
    const onToken = (event: Event) => {
      const token = (event as CustomEvent<{ token?: unknown }>).detail?.token;
      if (typeof token !== "string" || !FCM_TOKEN_PATTERN.test(token)) return;
      finish(token);
    };
    window.addEventListener("sra-luck-native-fcm-token", onToken);
    timer = setTimeout(() => finish(null), Math.max(1000, Math.min(timeoutMs, 20000)));
    if (!sendNativeNotificationAction("push:token")) finish(null);
  });
}
