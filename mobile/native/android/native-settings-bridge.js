/*
 * Adaptador de homologação do site HTTPS ao APK Capacitor.
 * NÃO publica mudanças no site nem concede permissão automaticamente.
 *
 * O Android injeta SraLuckNative somente na origem HTTPS da empresa via
 * WebViewCompat.addWebMessageListener. Mensagens são ações fixas, sem dados
 * pessoais e sempre validadas no MainActivity.
 *
 * Assim que a versão React nativa for publicada em produção, seus próprios
 * controles passam a utilizar o mesmo canal, sem mutação de DOM.
 */
(() => {
  if (location.origin !== "https://sra-luck-react-tan.vercel.app") return;
  window.__sraLuckNativeApp = true;
  if (window.__sraLuckSettingsBridgeInitialized) return;
  window.__sraLuckSettingsBridgeInitialized = true;

  const appName = "Aplicativo Sra. Luck";
  const notificationName = "Notificações";
  let nativeState = { permission: "checking", deliveryConfigured: false };
  let frameQueued = false;
  let lastStatusRequest = 0;
  let fcmDevice = null;
  let registrationBusy = false;
  let registeredAt = 0;
  let attempts = 0;

  // FCM não usa Web Push; o token chega da camada Firebase Android.
  // O endpoint só registra o token se o cookie HttpOnly da cliente for válido.
  async function syncFirebaseDevice() {
    if (registrationBusy || !fcmDevice || nativeState.permission !== "granted") return;
    // Não tentar vincular token a uma conta antes do login.
    if (location.pathname === "/login") return;
    // Revalidar inscrição no máximo a cada 6h, não fazer polling de API.
    if (registeredAt && Date.now() - registeredAt < 6 * 60 * 60 * 1000) return;
    if (attempts >= 6) return;
    registrationBusy = true;
    attempts++;
    try {
      const response = await fetch("/api/cliente/push/android/register", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fcmDevice),
      });
      if (response.status === 401) {
        // Sem sessão: aguardar a cliente entrar. Nunca enviar a outro usuário.
        return;
      }
      if (!response.ok) {
        // API ou migration não publicada: manter como pendente.
        nativeState.deliveryConfigured = false;
        scheduleUpdate();
        return;
      }
      const data = await response.json();
      registeredAt = Date.now();
      nativeState.deliveryConfigured = data.registered === true && data.deliveryConfigured === true;
      window.dispatchEvent(new CustomEvent("sra-luck-native-notifications", { detail: { ...nativeState } }));
      scheduleUpdate();
    } catch {
      nativeState.deliveryConfigured = false;
      scheduleUpdate();
    } finally {
      registrationBusy = false;
    }
  }

  window.addEventListener("sra-luck-native-fcm-token", (event) => {
    const { token, deviceKey } = event.detail || {};
    if (typeof token !== "string" || token.length < 32 ||
        typeof deviceKey !== "string" || deviceKey.length < 8) return;
    const changed = !fcmDevice || fcmDevice.token !== token || fcmDevice.deviceKey !== deviceKey;
    fcmDevice = { token, deviceKey };
    if (changed) { registeredAt = 0; attempts = 0; }
    void syncFirebaseDevice();
  });

  // Ao trocar de cliente, revogar o token ANTES de remover a sessão.
  // Intercepta apenas o endpoint de logout específico deste APK remoto.
  const fetchOriginal = window.fetch.bind(window);
  window.fetch = (resource, init) => {
    const inputUrl = typeof resource === "string" ? resource : resource?.url;
    let logout = false;
    try {
      const url = new URL(inputUrl, location.href);
      logout = url.origin === location.origin && url.pathname === "/api/cliente/logout"
        && (init?.method || resource?.method || "GET").toUpperCase() === "POST";
    } catch { /* URL não reconhecida */ }
    if (!logout || !fcmDevice) return fetchOriginal(resource, init);

    return (async () => {
      try {
        const unregister = await fetchOriginal("/api/cliente/push/android/unregister", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceKey: fcmDevice.deviceKey }),
        });
        if (!unregister.ok) throw new Error("Falha ao remover token");
        registeredAt = 0;
        nativeState.deliveryConfigured = false;
        scheduleUpdate();
      } catch {
        // Segurança da conta: não bloquear indefinidamente o logout do usuário.
        nativeState.deliveryConfigured = false;
      }
      return fetchOriginal(resource, init);
    })();
  };

  function send(action) {
    try {
      if (!window.SraLuckNative || typeof window.SraLuckNative.postMessage !== "function") {
        return false;
      }
      window.SraLuckNative.postMessage(action);
      return true;
    } catch {
      return false;
    }
  }

  function getSection(label) {
    for (const section of document.querySelectorAll("section")) {
      const firstRow = section.firstElementChild;
      const heading = firstRow?.firstElementChild?.firstElementChild;
      if (heading?.textContent?.trim() === label) {
        return {
          section,
          row: firstRow,
          status: firstRow.firstElementChild.children[1],
          badge: firstRow.children[1],
          button: section.querySelector("button"),
        };
      }
    }
    return null;
  }

  function setText(element, value) {
    if (element && element.textContent !== value) element.textContent = value;
  }

  function updateSettings() {
    const installed = getSection(appName);
    if (installed) {
      setText(installed.status, "Instalado neste celular");
      setText(installed.badge, "Instalado");
      if (installed.button && !installed.button.hidden) {
        installed.button.hidden = true;
        installed.button.style.display = "none";
      }
    }

    const notification = getSection(notificationName);
    if (!notification) return;

    const permission = nativeState.permission;
    const permitted = permission === "granted";
    const blocked = permission === "denied";
    const unavailable = permission === "unavailable";
    const checking = permission === "checking";

    const description = permitted
      ? nativeState.deliveryConfigured
        ? "Notificações Android configuradas"
        : "Permissão concedida; envio de avisos em configuração"
      : blocked
        ? "Notificações bloqueadas nas configurações do Android"
        : unavailable
          ? "Este APK precisa de atualização para ativar notificações"
          : checking
            ? "Verificando permissão do Android..."
            : "Permissão do Android ainda não concedida";

    setText(notification.status, description);
    setText(notification.badge, permitted
      ? nativeState.deliveryConfigured ? "Ativas" : "Permitidas"
      : blocked ? "Bloqueadas" : "Pendentes");

    if (notification.button) {
      const label = permitted ? "Permissão concedida"
        : blocked ? "Abrir configurações do Android"
        : checking ? "Verificando..." : "Ativar notificações";
      setText(notification.button, label);
      // No remote QA o React usa Notification.permission (WebView), que pode
      // estar unsupported. O botão é controlado pela permissão do Android.
      const disabled = permitted || checking || unavailable;
      if (notification.button.disabled !== disabled) notification.button.disabled = disabled;
    }
  }

  function scheduleUpdate() {
    if (frameQueued) return;
    frameQueued = true;
    requestAnimationFrame(() => {
      frameQueued = false;
      updateSettings();
    });
  }

  window.addEventListener("sra-luck-native-notifications", (event) => {
    const data = event.detail;
    if (!data || !["checking", "prompt", "granted", "denied", "unavailable"].includes(data.permission)) return;
    nativeState = {
      permission: data.permission,
      // Atualização de permissão não invalida o registro FCM já confirmado.
      deliveryConfigured: data.permission === "granted" &&
        (data.deliveryConfigured === true || (registeredAt > 0 && nativeState.deliveryConfigured)),
    };
    if (data.permission === "granted") {
      send("push:token");
      void syncFirebaseDevice();
    }
    scheduleUpdate();
  });

  document.addEventListener("click", (event) => {
    const button = event.target?.closest?.("button");
    if (!button) return;
    const section = button.closest("section");
    if (!section) return;
    const target = getSection(notificationName);
    const installed = getSection(appName);

    if (installed?.section === section) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (target?.section !== section || target.button !== button) return;

    // A implementação React remota ainda tenta Web Push; suprimir esse
    // handler somente nesta seção do APK e chamar a permissão real Android.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (nativeState.permission === "denied") send("notifications:settings");
    else if (nativeState.permission === "prompt") send("notifications:request");
  }, true);

  function refreshStatus() {
    if (Date.now() - lastStatusRequest < 350) return;
    lastStatusRequest = Date.now();
    if (!send("notifications:status")) {
      nativeState = { permission: "unavailable", deliveryConfigured: false };
    }
    scheduleUpdate();
  }

  function initialize() {
    scheduleUpdate();
    if (document.documentElement) {
      const observer = new MutationObserver(scheduleUpdate);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    window.dispatchEvent(new Event("sra-luck-native-ready"));
    refreshStatus();
    send("push:token");
    // Em navegação SPA, esperar o login sem exigir recarregar o APK.
    const fcmRetry = window.setInterval(() => {
      if (registeredAt || attempts >= 6) {
        window.clearInterval(fcmRetry);
        return;
      }
      if (fcmDevice && nativeState.permission === "granted") void syncFirebaseDevice();
      else send("push:token");
    }, 15_000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
  window.addEventListener("focus", () => { refreshStatus(); void syncFirebaseDevice(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshStatus();
  });
})();
