import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { MarcaSraLuck } from "@/components/cliente/MarcaSraLuck";
import "@/styles/clube-em-desenvolvimento.css";

/**
 * Estado temporário do Clube no app da cliente.
 * O catálogo, as missões e as operações de pontos permanecem no backend/admin,
 * mas não são consultados nem expostos nesta aba enquanto o Clube é preparado.
 */
interface ClubeScreenProps {
  onVoltar?: () => void;
  onIrParcelas: () => void;
  nomeCliente?: string;
}

export function ClubeScreen({ onVoltar }: ClubeScreenProps) {
  const reduzirMovimento = useReducedMotion();
  const [pulsoPresente, setPulsoPresente] = useState(0);

  return (
    <div className="sl-tab sl-clube-aguarde pb-8">
      <header className="px-5 pt-[calc(max(env(safe-area-inset-top),0px)+18px)]">
        <div className="flex min-h-[34px] items-center pr-[86px]">
          {onVoltar ? (
            <button
              type="button"
              onClick={onVoltar}
              aria-label="Voltar para Mais"
              className="flex items-center gap-[7px] text-[12px] text-[#6B1F2E]"
            >
              <ChevronRight className="h-4 w-4 rotate-180" aria-hidden="true" />
              Mais
            </button>
          ) : (
            <MarcaSraLuck className="sl-marca--aba" />
          )}
        </div>
        <h1 className="m-0 pt-[14px] font-heading text-[29px] font-semibold leading-[1.08]" style={{ color: "var(--clube-texto)" }}>
          Clube de Vantagens
        </h1>
        <p className="sl-clube-aguarde__intro">Um novo capítulo da sua jornada está chegando.</p>
      </header>

      <motion.section
        aria-labelledby="clube-em-desenvolvimento-titulo"
        className="sl-clube-aguarde__palco"
        initial={reduzirMovimento ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      >
        <div className="sl-clube-aguarde__luz" aria-hidden="true" />

        <div className="sl-clube-aguarde__arte">
          <span className="sl-clube-aguarde__halo" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--externa" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--tracejada" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--interna" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--um" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--dois" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--tres" />
          <motion.button
            type="button"
            aria-label="Animar presente do Clube de Vantagens"
            title="Toque no presente para revelar um brilho especial"
            className="sl-clube-aguarde__nucleo"
            onClick={() => setPulsoPresente((valor) => valor + 1)}
            animate={reduzirMovimento ? undefined : { y: [0, -5, 0] }}
            whileHover={reduzirMovimento ? undefined : { scale: 1.035 }}
            whileTap={reduzirMovimento ? undefined : { scale: 0.96 }}
            transition={reduzirMovimento ? undefined : { y: { duration: 5.4, ease: "easeInOut", repeat: Infinity }, scale: { type: "spring", stiffness: 310, damping: 24 } }}
          >
            <svg
              className="sl-clube-aguarde__presente"
              viewBox="0 0 100 112"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                <linearGradient id="sl-clube-caixa" x1="13" y1="41" x2="81" y2="105" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFEAD1" />
                  <stop offset=".48" stopColor="#F3CB99" />
                  <stop offset="1" stopColor="#CB8B56" />
                </linearGradient>
                <linearGradient id="sl-clube-tampa" x1="12" y1="41" x2="91" y2="61" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFF0DC" />
                  <stop offset="1" stopColor="#DCA675" />
                </linearGradient>
                <linearGradient id="sl-clube-fita" x1="42" y1="19" x2="58" y2="101" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#B65A69" />
                  <stop offset="1" stopColor="#78283C" />
                </linearGradient>
              </defs>
              <ellipse cx="50" cy="102" rx="37" ry="5" fill="#2C0919" opacity=".24" />
              <rect x="17" y="53" width="66" height="44" rx="7" fill="url(#sl-clube-caixa)" stroke="#FFECD1" strokeWidth="1.2" />
              <path d="M17 61h66v28a8 8 0 0 1-8 8H25a8 8 0 0 1-8-8V61Z" fill="#E5AA74" opacity=".2" />
              <path d="M46 53h10v44H46Z" fill="url(#sl-clube-fita)" />
              <path d="M46 53h3v44h-3Z" fill="#E8A4A3" opacity=".35" />
              <motion.g
                key={pulsoPresente}
                initial={false}
                animate={!reduzirMovimento && pulsoPresente > 0 ? { y: [0, -14, -11, 0], rotate: [0, -4, 2, 0] } : undefined}
                transition={{ duration: 1.05, times: [0, .3, .65, 1], ease: "easeInOut" }}
                style={{ originX: "50%", originY: "45%" }}
              >
                <rect x="11" y="43" width="78" height="18" rx="5" fill="url(#sl-clube-tampa)" stroke="#FFF2DA" strokeWidth="1.2" />
                <path d="M45.5 43h11v18h-11Z" fill="url(#sl-clube-fita)" />
                <path d="M49.5 42.5C32 43 24 36 29 28c6-9 17 4 21 14.5Z" fill="#F5D4B0" stroke="#FFEFDA" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M50.5 42.5C68 43 76 36 71 28c-6-9-17 4-21 14.5Z" fill="#EFC18F" stroke="#FFEFDA" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M50 42c-9-13-18-16-19-10" stroke="#B46D68" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
                <path d="M50 42c9-13 18-16 19-10" stroke="#B46D68" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
                <circle cx="50" cy="43" r="4.4" fill="#FFE6C6" stroke="#D6A079" strokeWidth="1" />
              </motion.g>
              <path d="M28 70h11M61 70h11" stroke="#FFF0D8" strokeLinecap="round" opacity=".56" />
            </svg>
            <AnimatePresence initial={false}>
              {!reduzirMovimento && pulsoPresente > 0 && (
                <motion.span
                  key={pulsoPresente}
                  aria-hidden="true"
                  className="sl-clube-aguarde__onda"
                  initial={{ scale: 0.76, opacity: 0.85 }}
                  animate={{ scale: 1.95, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.1, ease: "easeOut" }}
                />
              )}
            </AnimatePresence>
          </motion.button>
        </div>

        <motion.div
          className="sl-clube-aguarde__selo"
          initial={reduzirMovimento ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: reduzirMovimento ? 0 : 0.35 }}
        >
          <span className="sl-clube-aguarde__selo-ponto" aria-hidden="true" />
          Em desenvolvimento
        </motion.div>

        <motion.h2
          id="clube-em-desenvolvimento-titulo"
          className="sl-clube-aguarde__titulo"
          initial={reduzirMovimento ? false : { opacity: 0, y: 13 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: reduzirMovimento ? 0 : 0.48 }}
        >
          Estamos preparando algo <em>especial</em> para você.
        </motion.h2>

        <motion.p
          className="sl-clube-aguarde__descricao"
          initial={reduzirMovimento ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: reduzirMovimento ? 0 : 0.62 }}
        >
          Nosso Clube de Vantagens está ganhando forma. Em breve, este espaço vai reunir novidades pensadas com carinho para celebrar cada conquista da sua jornada.
        </motion.p>

        <p className="sl-clube-aguarde__fecho">O melhor ainda está por vir.</p>
      </motion.section>

      <p className="sl-clube-aguarde__rodape">
        Sra. Luck · Cuidando de cada etapa da sua jornada
      </p>
    </div>
  );
}
