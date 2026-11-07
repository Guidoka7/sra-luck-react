export type AdminPalette = {
  primary: string;
  accent: string;
  highlight: string;
};

export const DEFAULT_ADMIN_PALETTE: AdminPalette = {
  primary: "#7A2632",
  accent: "#B9787F",
  highlight: "#A8834E",
};

const STORAGE_KEY = "sra-luck-admin-palette";
const HEX = /^#[0-9a-f]{6}$/i;

function safeHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value.trim()) ? value.trim().toUpperCase() : fallback;
}

export function normalizarPaleta(value?: Partial<AdminPalette> | null): AdminPalette {
  return {
    primary: safeHex(value?.primary, DEFAULT_ADMIN_PALETTE.primary),
    accent: safeHex(value?.accent, DEFAULT_ADMIN_PALETTE.accent),
    highlight: safeHex(value?.highlight, DEFAULT_ADMIN_PALETTE.highlight),
  };
}

export function lerPaletaLocal(): AdminPalette {
  if (typeof window === "undefined") return DEFAULT_ADMIN_PALETTE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ADMIN_PALETTE;
    return normalizarPaleta(JSON.parse(raw) as Partial<AdminPalette>);
  } catch {
    return DEFAULT_ADMIN_PALETTE;
  }
}

function canais(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function paraHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function luminancia(hex: string): number {
  const [r, g, b] = canais(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const TEXTO_CLARO = "#FFFDFC";
const TEXTO_ESCURO = "#2B1B1D";

/**
 * Variáveis lidas pelo shell real do Admin (`.zip-admin` em src/styles/admin-zip.css).
 * Só existem quando a cor escolhida difere da paleta padrão: sem elas, o shell
 * usa os tokens aprovados do ZIP como fallback, então o visual padrão não muda.
 * Valem para o tema claro; o tema escuro mantém a paleta própria (contraste).
 * null = remover a variável.
 */
export function variaveisShellAdmin(palette: AdminPalette): Record<string, string | null> {
  const p = normalizarPaleta(palette);
  const primaria = p.primary !== DEFAULT_ADMIN_PALETTE.primary ? p.primary : null;
  // Texto sobre a cor principal (botões, item ativo do menu): o que tiver mais contraste.
  const l = primaria ? luminancia(primaria) : 0;
  const textoEscuro = primaria !== null && (l + 0.05) / (luminancia(TEXTO_ESCURO) + 0.05) > (luminancia(TEXTO_CLARO) + 0.05) / (l + 0.05);
  return {
    "--sl-zip-primary": primaria,
    "--sl-zip-primary-light": primaria ? paraHex(canais(primaria).map((v) => v + (255 - v) * 0.18) as [number, number, number]) : null,
    "--sl-zip-primary-dark": primaria ? paraHex(canais(primaria).map((v) => v * 0.82) as [number, number, number]) : null,
    "--sl-zip-on-accent": textoEscuro ? TEXTO_ESCURO : null,
    "--sl-zip-accent": p.accent !== DEFAULT_ADMIN_PALETTE.accent ? p.accent : null,
    "--sl-zip-highlight": p.highlight !== DEFAULT_ADMIN_PALETTE.highlight ? p.highlight : null,
  };
}

export function aplicarPaleta(palette: AdminPalette): void {
  if (typeof document === "undefined") return;
  const p = normalizarPaleta(palette);
  const root = document.documentElement;
  // --sl-*: usadas pelo AdminModuleShell (legado, fora do runtime principal).
  root.style.setProperty("--sl-primary", p.primary);
  root.style.setProperty("--sl-accent", p.accent);
  root.style.setProperty("--sl-highlight", p.highlight);
  for (const [nome, valor] of Object.entries(variaveisShellAdmin(p))) {
    if (valor) root.style.setProperty(nome, valor);
    else root.style.removeProperty(nome);
  }
}

export function salvarPaletaLocal(palette: AdminPalette): AdminPalette {
  const normalized = normalizarPaleta(palette);
  aplicarPaleta(normalized);
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized)); } catch {}
  }
  return normalized;
}

export function paletaDeConfiguracoes(config: Record<string, unknown> | null | undefined): AdminPalette | null {
  if (!config) return null;
  const primary = config.tema_cor_primaria;
  const accent = config.tema_cor_secundaria;
  const highlight = config.tema_cor_destaque;
  if (typeof primary !== "string" && typeof accent !== "string" && typeof highlight !== "string") return null;
  return normalizarPaleta({
    primary: typeof primary === "string" ? primary : undefined,
    accent: typeof accent === "string" ? accent : undefined,
    highlight: typeof highlight === "string" ? highlight : undefined,
  });
}
