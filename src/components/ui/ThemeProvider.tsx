"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { aplicarTemaPainel } from "@/lib/temaPainel";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

const STORAGE_KEY = "sra-luck-theme";

const ThemeContext = createContext<ThemeContextValue | null>(null);

function syncThemeColor(theme: Theme) {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  if (!window.location.pathname.startsWith("/admin")) return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#0F1014" : "#F6E8E4");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");

  // Modo claro é o padrão. Quando a cliente/admin escolhe um tema,
  // a preferência fica persistida entre rotas, recarregamentos e sessões.
  useEffect(() => {
    let next: Theme = "light";
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "dark" || saved === "light") next = saved;
    } catch {}

    setThemeState(next);
  }, []);

  // O app da cliente possui tema próprio (data-tema-cliente). A classe
  // global do painel não pode escurecer seus cards e calendários claros.
  useEffect(() => {
    const sincronizar = () => {
      aplicarTemaPainel(theme, window.location.pathname);
      syncThemeColor(theme);
    };
    sincronizar();
    window.addEventListener("app:navigate", sincronizar);
    window.addEventListener("popstate", sincronizar);
    return () => {
      window.removeEventListener("app:navigate", sincronizar);
      window.removeEventListener("popstate", sincronizar);
    };
  }, [theme]);

  function setTheme(next: Theme) {
    setThemeState(next);
    aplicarTemaPainel(next, window.location.pathname);
    syncThemeColor(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
    }),
    [theme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
