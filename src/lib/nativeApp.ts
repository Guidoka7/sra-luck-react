import { Capacitor } from "@capacitor/core";

export const isNativeApp = () => Capacitor.isNativePlatform();

/**
 * O comportamento nativo é instalado somente dentro do Android/iOS.
 * Navegação e plugins do PWA continuam intactos no navegador.
 */
export async function instalarNavegacaoNativa(): Promise<void> {
  if (!isNativeApp()) return;

  document.documentElement.dataset.sraNative = Capacitor.getPlatform();
  const { App } = await import("@capacitor/app");

  await App.addListener("backButton", async ({ canGoBack }) => {
    const path = window.location.pathname;
    if (path === "/login" || path === "/") {
      await App.exitApp();
      return;
    }
    if (canGoBack) {
      window.history.back();
      window.dispatchEvent(new Event("app:navigate"));
      return;
    }
    // Não fechar um formulário ou fluxo financeiro sem confirmação.
    await App.minimizeApp();
  });

  await App.addListener("appUrlOpen", ({ url }) => {
    try {
      const parsed = new URL(url);
      // Evita deep links que abram áreas administrativas dentro do app cliente.
      if (parsed.pathname.startsWith("/admin") || parsed.pathname.startsWith("/equipe")) return;
      if (!["/login", "/agenda", "/app", "/cliente"].includes(parsed.pathname)) return;
      window.history.pushState({}, "", parsed.pathname);
      window.dispatchEvent(new Event("app:navigate"));
    } catch {
      // Ignorar URLs inválidas.
    }
  });
}
