import { useCallback, useEffect, useState } from "react";

export type MarketingTheme = "light" | "dark";
const STORAGE_KEY = "sra-luck:marketing-theme";

/** Respeita uma escolha anterior e usa o tema do aparelho no primeiro acesso. */
function initialMarketingTheme(): MarketingTheme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Armazenamento pode estar bloqueado em navegação privativa.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useMarketingTheme() {
  const [theme, setTheme] = useState<MarketingTheme>(initialMarketingTheme);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Mantém a escolha válida nesta sessão mesmo sem armazenamento.
    }
  }, [theme]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && (event.newValue === "dark" || event.newValue === "light")) {
        setTheme(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(current => current === "dark" ? "light" : "dark");
  }, []);

  return { theme, toggleTheme };
}
