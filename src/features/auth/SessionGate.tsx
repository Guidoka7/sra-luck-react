import { useEffect, useMemo, useState, type ReactNode } from "react";
import { lerCacheCliente, limparCacheCliente } from "@/lib/clienteAgenda";
import { MARK_SRC } from "@/assets/brand";
import { isCapacitorNativeApp } from "@/lib/pwaInstall";
import { clientSettingsDestination } from "@/lib/clientSettingsNavigation";

interface SessionGateProps {
  audience: "admin" | "cliente" | "equipe";
  children: ReactNode;
}

function previewPermitido(): boolean {
  const host = window.location.hostname.toLowerCase();
  // Preview sem autenticação fica restrito ao ambiente local de desenvolvimento.
  // Domínios públicos (inclusive *.vercel.app) nunca podem ignorar a validação de sessão.
  // O Android Capacitor utiliza https://localhost para assets locais.
  // Nunca permitir o bypass de preview nesse runtime.
  return !isCapacitorNativeApp() && (host === "localhost" || host === "127.0.0.1");
}

export function SessionGate({ audience, children }: SessionGateProps) {
  // Cliente com dados já guardados neste aparelho: abre a área na hora enquanto
  // a sessão é confirmada em segundo plano. Se a sessão não for válida, os
  // dados locais são apagados e ela volta ao login (as APIs exigem sessão).
  const [state, setState] = useState<"checking" | "ok" | "denied">(() => (audience === "cliente" && lerCacheCliente() ? "ok" : "checking"));
  const preview = useMemo(() => {
    const solicitado = new URLSearchParams(window.location.search).get("preview") === "1";
    return solicitado && previewPermitido();
  }, []);

  useEffect(() => {
    if (preview) {
      setState("ok");
      return;
    }
    const endpoint = audience === "admin" ? "/api/admin/session" : audience === "equipe" ? "/api/equipe/session" : "/api/cliente/session";
    fetch(endpoint, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) return false;
        const data = await response.json().catch(() => ({})) as { autenticado?: boolean };
        return data.autenticado === true;
      })
      .then((ok) => setState(ok ? "ok" : "denied"))
      // Falha de rede (ex.: sem internet) não é sessão inválida: quem já estava
      // aberta com dados locais continua; sem dados, segue o fluxo normal.
      .catch(() => setState((atual) => (audience === "cliente" && atual === "ok" ? "ok" : "denied")));
  }, [audience, preview]);

  useEffect(() => {
    if (state !== "denied") return;
    if (audience === "cliente") limparCacheCliente();
    const login = audience === "admin" ? "/admin/login" : audience === "equipe" ? "/equipe/login" : "/login";
    window.location.replace(audience === "cliente" ? clientSettingsDestination("/login", window.location.search) : login);
  }, [audience, state]);

  if (state === "ok") {
    return <>{preview && <div style={{position:"fixed",right:10,bottom:84,zIndex:9999,background:"#7f6038",color:"white",fontSize:10,padding:"6px 9px",borderRadius:999}}>Modo preview local</div>}{children}</>;
  }

  return (
    <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#f7f3eb",fontFamily:"Inter,system-ui"}}>
      <div style={{textAlign:"center",color:"#755b39"}}>
        <img src={MARK_SRC} alt="Sra. Luck" style={{width:48,height:48,objectFit:"contain",margin:"0 auto 12px"}} />
        <strong style={{display:"block",fontFamily:"Georgia,serif",fontSize:20}}>Validando seu acesso</strong>
        <span style={{fontSize:11,opacity:.65}}>Só um instante...</span>
      </div>
    </main>
  );
}
