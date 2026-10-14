import { motion, useReducedMotion } from "framer-motion";
import { LOGO_SRC } from "@/assets/brand";
import "./marketing-brand.css";

/**
 * A logo oficial permanece intacta. Apenas sua apresentação no Marketing
 * recebe um suporte de materiais, luz e profundidade discreta.
 */
export function MarketingBrand() {
  const reducedMotion = useReducedMotion();

  return (
    <div className="mk-brand mk-brand-official">
      <motion.div
        className="mk-brand-official-frame"
        initial={reducedMotion ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={reducedMotion ? undefined : { y: -1, scale: 1.012 }}
        transition={{ duration: 0.38, ease: [0.22, 0.78, 0.28, 1] }}
      >
        <span className="mk-brand-official-sheen" aria-hidden="true" />
        <img
          className="mk-brand-official-logo"
          src={LOGO_SRC}
          alt="Sra. Luck — Cirurgia Programada"
          width={120}
          height={38}
          decoding="async"
        />
      </motion.div>
      <small className="mk-brand-official-label">MARKETING · INTELIGÊNCIA</small>
    </div>
  );
}
