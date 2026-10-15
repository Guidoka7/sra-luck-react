import { LOGO_SRC } from "@/assets/brand";
import "./marketing-brand.css";

/** Logo oficial, sem moldura: integrada ao cabeçalho do Marketing. */
export function MarketingBrand() {
  return (
    <div className="mk-brand mk-brand-official">
      <img
        className="mk-brand-official-logo"
        src={LOGO_SRC}
        alt="Sra. Luck — Cirurgia Programada"
        width={138}
        height={44}
        decoding="async"
      />
      <small className="mk-brand-official-label">MARKETING · INTELIGÊNCIA</small>
    </div>
  );
}
