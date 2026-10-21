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
  const [pulsoMarca, setPulsoMarca] = useState(0);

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
            aria-label="Reproduzir brilho da marca Sra. Luck"
            title="Toque para iluminar a marca"
            className="sl-clube-aguarde__nucleo"
            onClick={() => setPulsoMarca((valor) => valor + 1)}
            animate={reduzirMovimento ? undefined : { y: [0, -5, 0] }}
            whileHover={reduzirMovimento ? undefined : { scale: 1.035 }}
            whileTap={reduzirMovimento ? undefined : { scale: 0.96 }}
            transition={reduzirMovimento ? undefined : { y: { duration: 5.4, ease: "easeInOut", repeat: Infinity }, scale: { type: "spring", stiffness: 310, damping: 24 } }}
          >
            <MarcaSraLuck className="sl-clube-aguarde__marca" alt="Marca oficial Sra. Luck" />
            <AnimatePresence initial={false}>
              {!reduzirMovimento && pulsoMarca > 0 && (
                <motion.span
                  key={pulsoMarca}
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
