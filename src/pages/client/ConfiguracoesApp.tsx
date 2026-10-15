import { useEffect, useState } from "react";
import { SecaoAparencia } from "@/components/cliente/tema/ControlesTema";
import { toast } from "sonner";
import { isCapacitorNativeApp, isPwaInstalada } from "@/lib/pwaInstall";
import {
  openNativeNotificationSettings,
  readNativeNotificationState,
  requestNativeNotificationPermission,
  requestNativeNotificationStatus,
  type NativeNotificationState,
} from "@/lib/nativeNotifications";

function permissionAtual(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

export function ConfiguracoesApp({ onVoltar }: { onVoltar: () => void }) {
  const [nativo, setNativo] = useState(isCapacitorNativeApp);
  const [instalado, setInstalado] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [pushAtivo, setPushAtivo] = useState(false);
  const [nativeState, setNativeState] = useState<NativeNotificationState>({ permission: "checking", deliveryConfigured: false });
  const [checando, setChecando] = useState(true);

  useEffect(() => {
    let ativo = true;

    const atualizar = async () => {
      // A instalação nativa não utiliza o manifest nem a assinatura Web Push.
      const noAndroid = isCapacitorNativeApp();
      if (noAndroid) {
        if (!ativo) return;
        setNativo(true);
        setInstalado(true);
        setPushAtivo(false);
        setChecando(false);
        if (!requestNativeNotificationStatus()) {
          setNativeState({ permission: "unavailable", deliveryConfigured: false });
        }
        return;
      }

      const instaladoAgora = isPwaInstalada();
      const permissaoAgora = permissionAtual();
      let assinaturaAtiva = false;
      if (permissaoAgora === "granted" && "serviceWorker" in navigator && "PushManager" in window) {
        try {
          const registration = await navigator.serviceWorker.ready;
          assinaturaAtiva = Boolean(await registration.pushManager.getSubscription());
        } catch {
          assinaturaAtiva = false;
        }
      }
      if (!ativo) return;
      setNativo(false);
      setInstalado(instaladoAgora);
      setPermission(permissaoAgora);
      setPushAtivo(assinaturaAtiva);
      setChecando(false);
    };

    const aoEstadoNativo = (event: Event) => {
      const estado = readNativeNotificationState(event);
      if (!ativo || !estado) return;
      setNativo(true);
      setInstalado(true);
      setNativeState(estado);
      setChecando(false);
    };

    void atualizar();
    const aoAtualizar = () => void atualizar();

    window.addEventListener("sra-luck-native-notifications", aoEstadoNativo);
    window.addEventListener("sra-luck-native-ready", aoAtualizar);
    window.addEventListener("appinstalled", aoAtualizar);
    window.addEventListener("sra-luck-pwa-installed", aoAtualizar);
    window.addEventListener("sra-luck-push-updated", aoAtualizar);
    window.addEventListener("focus", aoAtualizar);
    document.addEventListener("visibilitychange", aoAtualizar);

    return () => {
      ativo = false;
      window.removeEventListener("sra-luck-native-notifications", aoEstadoNativo);
      window.removeEventListener("sra-luck-native-ready", aoAtualizar);
      window.removeEventListener("appinstalled", aoAtualizar);
      window.removeEventListener("sra-luck-pwa-installed", aoAtualizar);
      window.removeEventListener("sra-luck-push-updated", aoAtualizar);
      window.removeEventListener("focus", aoAtualizar);
      document.removeEventListener("visibilitychange", aoAtualizar);
    };
  }, []);

  function instalarApp() {
    if (nativo || instalado) {
      toast.success("O aplicativo Sra. Luck já está instalado neste celular.");
      return;
    }
    window.dispatchEvent(new Event("sra-luck-pwa-install-request"));
  }

  function ativarNotificacoes() {
    if (nativo) {
      if (nativeState.permission === "granted") {
        toast.info(nativeState.deliveryConfigured
          ? "Permissão de notificações concedida."
          : "Permissão Android concedida. O envio de avisos nativos ainda depende da integração FCM.");
        return;
      }
      const executou = nativeState.permission === "denied"
        ? openNativeNotificationSettings()
        : requestNativeNotificationPermission();
      if (!executou) toast.error("Este APK não disponibiliza a solicitação nativa. Atualize a versão Android.");
      return;
    }

    if (!instalado) {
      toast.info("Instale o aplicativo primeiro. Depois, volte aqui para ativar as notificações.");
      window.dispatchEvent(new Event("sra-luck-pwa-install-request"));
      return;
    }
    if (pushAtivo) {
      toast.success("As notificações já estão ativas neste celular.");
      return;
    }
    window.dispatchEvent(new Event("sra-luck-push-request"));
  }

  const notificacaoTexto = nativo
    ? nativeState.permission === "granted"
      ? nativeState.deliveryConfigured ? "Notificações Android configuradas" : "Permissão concedida; envio de avisos em configuração"
      : nativeState.permission === "denied"
        ? "Notificações bloqueadas nas configurações do Android"
        : nativeState.permission === "unavailable"
          ? "Atualize o APK para ativar notificações nativas"
          : nativeState.permission === "checking"
            ? "Verificando permissão do Android..."
            : "Permissão do Android ainda não concedida"
    : pushAtivo
      ? "Ativas e registradas"
      : permission === "granted"
        ? "Permissão concedida; falta concluir a ativação"
        : permission === "denied"
          ? "Bloqueadas no celular"
          : permission === "unsupported"
            ? "Não suportadas neste navegador"
            : "Desativadas";

  const notificacaoAtiva = nativo ? nativeState.permission === "granted" && nativeState.deliveryConfigured : pushAtivo;
  const notificacaoBloqueada = nativo ? nativeState.permission === "denied" : permission === "denied";
  const notificacaoBadge = nativo
    ? nativeState.permission === "granted" ? (nativeState.deliveryConfigured ? "Ativas" : "Permitidas") : notificacaoBloqueada ? "Bloqueadas" : "Pendente"
    : pushAtivo ? "Ativas" : notificacaoBloqueada ? "Bloqueadas" : "Pendentes";
  const notificacaoBotao = nativo
    ? nativeState.permission === "granted" ? "Permissão concedida" : notificacaoBloqueada ? "Abrir configurações do Android" : "Ativar notificações"
    : pushAtivo ? "Notificações ativadas" : notificacaoBloqueada ? "Verificar permissão" : permission === "granted" ? "Concluir ativação" : "Ativar notificações";
  const desabilitarBotao = checando || (nativo
    ? nativeState.permission === "granted" || nativeState.permission === "checking" || nativeState.permission === "unavailable"
    : pushAtivo || permission === "unsupported");

  return (
    <div className="sl-tab pb-6">
      <div className="px-[18px] pt-[calc(max(env(safe-area-inset-top),0px)+18px)]">
        <button type="button" onClick={onVoltar} className="flex items-center gap-[7px] text-[12px] font-normal text-[#6B1F2E]">
          <svg width="15" height="15" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.35"><path d="M9 3 5 7l4 4"/></svg>
          Mais
        </button>
        <div className="pt-[16px] font-heading text-[29px] font-semibold leading-[1.08] text-[#2E2422]">Configurações</div>
        <p className="pt-1 text-[12px] font-light leading-[1.45] text-[#8A7B77]">Aplicativo e permissões deste celular.</p>
      </div>

      <div className="grid gap-[10px] px-[18px] pt-5">
        <SecaoAparencia />

        <section className="rounded-[18px] border border-[#ECE2DF] bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-medium text-[#4B3936]">Aplicativo Sra. Luck</div>
              <div className="pt-[3px] text-[10.5px] font-light text-[#8D7D79]">{checando ? "Verificando..." : instalado ? "Instalado neste celular" : "Ainda não instalado"}</div>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${instalado ? "bg-[#EAF5EE] text-[#3F7D5B]" : "bg-[#F7F0EE] text-[#8A6D67]"}`}>
              {instalado ? "Instalado" : "Pendente"}
            </span>
          </div>
          {!nativo && (
            <button type="button" onClick={instalarApp} disabled={instalado || checando} className="mt-4 w-full rounded-[11px] bg-[#6B1F2E] px-3 py-[11px] text-[10.8px] font-semibold text-white disabled:cursor-default disabled:opacity-45">
              {instalado ? "Aplicativo instalado" : "Instalar aplicativo"}
            </button>
          )}
        </section>

        <section className="rounded-[18px] border border-[#ECE2DF] bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-medium text-[#4B3936]">Notificações</div>
              <div className="pt-[3px] text-[10.5px] font-light text-[#8D7D79]">{checando ? "Verificando..." : notificacaoTexto}</div>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${notificacaoAtiva || (nativo && nativeState.permission === "granted") ? "bg-[#EAF5EE] text-[#3F7D5B]" : notificacaoBloqueada ? "bg-[#FBEBEA] text-[#8F2A25]" : "bg-[#F7F0EE] text-[#8A6D67]"}`}>
              {notificacaoBadge}
            </span>
          </div>
          <button type="button" onClick={ativarNotificacoes} disabled={desabilitarBotao} className="mt-4 w-full rounded-[11px] border border-[#D9C6C1] bg-[#FFF9F8] px-3 py-[11px] text-[10.8px] font-semibold text-[#6B1F2E] disabled:cursor-default disabled:opacity-45">
            {notificacaoBotao}
          </button>
          {notificacaoBloqueada && (
            <p className="pt-2 text-[9.8px] font-light leading-[1.45] text-[#9A7771]">A permissão foi bloqueada. Libere as notificações do Sra. Luck nas configurações {nativo ? "do Android" : "do navegador/celular"} e toque novamente.</p>
          )}
          {nativo && nativeState.permission === "granted" && !nativeState.deliveryConfigured && (
            <p className="pt-2 text-[9.8px] font-light leading-[1.45] text-[#9A7771]">Este aparelho permite notificações. O recebimento de avisos será disponibilizado após a integração de envio nativo (FCM).</p>
          )}
        </section>
      </div>
    </div>
  );
}
