import type { PostHog, PostHogConfig } from "posthog-js/dist/module.no-external";

// Chave de ingestão pública, nunca uma chave pessoal/de administração.
const PUBLIC_KEY = "phc_DaDrnirXRzFQc3GymSkKHP9f72ZQnh2pzcV8okRHoL8j";
const HOST = "https://us.i.posthog.com";
const PRODUCTION_HOSTS = new Set((import.meta.env.VITE_POSTHOG_PRODUCTION_HOSTS || "sra-luck-react-ruby.vercel.app,sra-luck-react-juntoapp.vercel.app,sra-luck-react-git-main-juntoapp.vercel.app").split(",").map((host: string) => host.trim().toLowerCase()).filter(Boolean));

export function ambientePostHog(hostname: string) {
  return PRODUCTION_HOSTS.has(hostname.toLowerCase()) ? "producao" : "homologacao";
}
const EVENTOS = ["sra_luck_tela_aberta", "sra_luck_login_resultado", "sra_luck_falha_tecnica"] as const;
type Evento = typeof EVENTOS[number];
const TELAS = new Set([
  "login", "admin_login", "equipe_login", "cliente", "equipe",
  "admin_visao-geral", "admin_previsoes", "admin_agenda", "admin_clientes",
  "admin_financeiro", "admin_relatorios", "admin_clube", "admin_bi",
  "admin_equipe", "admin_notificacoes", "admin_configuracoes",
  "cliente_agenda", "cliente_boletos", "cliente_inicio", "cliente_mais", "cliente_perfil",
]);
const CODIGOS = new Set(["GLOBAL_JS_ERROR", "UNHANDLED_REJECTION", "RESOURCE_LOAD_ERROR", "API_HTTP_ERROR", "API_NETWORK_ERROR", "CONSOLE_ERROR"]);
let cliente: Promise<PostHog | null> | undefined;
let ultimaTela = "";
let ultimaTelaEm = 0;

export function requisicaoPostHog(url: string) {
  try {
    const host = import.meta.env.VITE_POSTHOG_HOST || HOST;
    return new URL(url, "https://app.invalid").origin === new URL(host).origin;
  } catch { return false; }
}

/** Somente nomes fixos de telas: IDs, consultas e fragmentos nunca são enviados. */
export function telaPostHog(tela: string): string | null {
  if (tela.startsWith("app:")) {
    const nome = `cliente_${tela.slice(4)}`;
    return TELAS.has(nome) ? nome : null;
  }
  const partes = tela.split(/[?#]/, 1)[0].split("/").filter(Boolean);
  if (partes[0] === "admin") {
    const nome = `admin_${partes[1] || "visao-geral"}`;
    return TELAS.has(nome) ? nome : null;
  }
  if (partes[0] === "equipe") return partes[1] === "login" ? "equipe_login" : "equipe";
  if (partes[0] === "login" || !partes.length) return "login";
  if (["agenda", "app", "cliente", "agenda-legado"].includes(partes[0])) return "cliente";
  return null;
}

/** Reconstrói o payload por lista permitida, inclusive as propriedades automáticas do SDK. */
export function propriedadesPostHog(evento: string, dados: Record<string, unknown>) {
  if (!EVENTOS.includes(evento as Evento)) return null;
  const props: Record<string, unknown> = { sistema: "sra_luck", $geoip_disable: true, $ip: "0.0.0.0", $process_person_profile: false };
  for (const key of ["distinct_id", "$session_id"]) {
    if (typeof dados[key] === "string" && /^[a-f0-9-]{36}$/i.test(dados[key])) props[key] = dados[key];
  }
  if (TELAS.has(String(dados.tela))) props.tela = dados.tela;
  if (["cliente", "admin", "equipe"].includes(String(dados.publico))) props.publico = dados.publico;
  if (["sucesso", "falha", "dados_invalidos"].includes(String(dados.resultado))) props.resultado = dados.resultado;
  if (CODIGOS.has(String(dados.codigo))) props.codigo = dados.codigo;
  if (["info", "warn", "error", "fatal"].includes(String(dados.nivel))) props.nivel = dados.nivel;
  if (["producao", "homologacao"].includes(String(dados.ambiente))) props.ambiente = dados.ambiente;
  if (typeof dados.status_http === "number" && Number.isInteger(dados.status_http) && dados.status_http >= 400 && dados.status_http <= 599) props.status_http = dados.status_http;
  return props;
}

export const configPostHog: Partial<PostHogConfig> = {
  api_host: HOST,
  autocapture: false,
  capture_pageview: false,
  capture_pageleave: false,
  capture_exceptions: false,
  capture_performance: false,
  capture_heatmaps: false,
  enable_recording_console_log: false,
  capture_dead_clicks: false,
  rageclick: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_product_tours: true,
  disable_external_dependency_loading: true,
  advanced_disable_feature_flags: true,
  advanced_disable_decide: true,
  person_profiles: "never",
  persistence: "memory",
  ip: false,
  respect_dnt: true,
  on_request_error: () => { /* indisponibilidade de analytics não vira erro operacional */ },
  before_send: (evento) => {
    if (!evento) return null;
    const properties = propriedadesPostHog(evento.event, evento.properties);
    // O protocolo de ingestão exige o token público dentro de properties.
    // Reaplica somente a chave configurada; nunca preserva tokens arbitrários.
    return properties ? { ...evento, properties: { ...properties, token: import.meta.env.VITE_POSTHOG_KEY || PUBLIC_KEY } } : null;
  },
};

function obterCliente() {
  if (typeof window === "undefined" || !import.meta.env.PROD || import.meta.env.VITE_POSTHOG_ENABLED === "false") return Promise.resolve(null);
  cliente ??= import("posthog-js/dist/module.no-external").then(({ default: sdk }) => {
    sdk.init(import.meta.env.VITE_POSTHOG_KEY || PUBLIC_KEY, {
      ...configPostHog,
      api_host: import.meta.env.VITE_POSTHOG_HOST || HOST,
    });
    return sdk;
  }).catch(() => null);
  return cliente;
}

export function registrarEventoPostHog(evento: Evento, dados: Record<string, unknown> = {}) {
  const properties = propriedadesPostHog(evento, dados);
  if (!properties) return;
  const ambiente = typeof window !== "undefined" ? ambientePostHog(window.location.hostname) : "homologacao";
  void obterCliente().then((sdk) => {
    try { sdk?.capture(evento, { ...properties, ambiente }); } catch { /* analytics não interrompe o app */ }
  }).catch(() => undefined);
}

export function registrarTelaPostHog(tela: string) {
  const nome = telaPostHog(tela);
  if (!nome || (nome === ultimaTela && Date.now() - ultimaTelaEm < 5000)) return;
  ultimaTela = nome;
  ultimaTelaEm = Date.now();
  registrarEventoPostHog("sra_luck_tela_aberta", { tela: nome });
}
