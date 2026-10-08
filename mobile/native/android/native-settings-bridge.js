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
      deliveryConfigured: data.deliveryConfigured === true,
    };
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
  window.addEventListener("focus", refreshStatus);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshStatus();
  });
})();
