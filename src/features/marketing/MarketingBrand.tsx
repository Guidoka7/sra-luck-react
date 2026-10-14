import { LOGO_SRC } from "@/assets/brand";
import "./marketing-brand.css";

/** Marca oficial já utilizada no aplicativo, compartilhada pelas páginas de Marketing. */
export function MarketingBrand() {
  return (
    <div className="mk-brand mk-brand-official">
      <img
        className="mk-brand-official-logo"
        src={LOGO_SRC}
        alt="Sra. Luck — Cirurgia Programada"
        width={120}
        height={38}
        decoding="async"
      />
      <small className="mk-brand-official-label">MARKETING · INTELIGÊNCIA</small>
    </div>
  );
}
