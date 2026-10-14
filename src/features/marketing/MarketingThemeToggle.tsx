import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { MoonStar, Sun } from "lucide-react";
import type { MarketingTheme } from "./useMarketingTheme";
import "./marketing-theme.css";

export function MarketingThemeToggle({ theme, onToggle }: { theme: MarketingTheme; onToggle: () => void }) {
  const reduce = useReducedMotion();
  const dark = theme === "dark";

  return (
    <motion.button
      type="button"
      className="mk-theme-toggle"
      onClick={onToggle}
      aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      title={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      aria-pressed={dark}
      whileTap={reduce ? undefined : { scale: 0.94 }}
      transition={{ duration: 0.15 }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          className="mk-theme-toggle-icon"
          initial={reduce ? false : { opacity: 0, rotate: dark ? -30 : 30, scale: 0.75 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={reduce ? undefined : { opacity: 0, rotate: dark ? 30 : -30, scale: 0.75 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: "easeOut" }}
          aria-hidden="true"
        >
          {dark ? <Sun size={17} strokeWidth={1.8} /> : <MoonStar size={17} strokeWidth={1.8} />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
