import { motion, useReducedMotion } from "framer-motion";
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

        <div className="sl-clube-aguarde__arte" aria-hidden="true">
          <span className="sl-clube-aguarde__halo" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--externa" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--tracejada" />
          <span className="sl-clube-aguarde__orbita sl-clube-aguarde__orbita--interna" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--um" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--dois" />
          <span className="sl-clube-aguarde__ponto sl-clube-aguarde__ponto--tres" />
          <motion.span
            className="sl-clube-aguarde__nucleo"
            animate={reduzirMovimento ? undefined : { y: [0, -6, 0], rotate: [-2, 2, -2] }}
            transition={reduzirMovimento ? undefined : { duration: 6, ease: "easeInOut", repeat: Infinity }}
          >
            <svg className="sl-clube-aguarde__icone" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path d="M32 8c3.4 13.7 8.3 18.6 22 22-13.7 3.4-18.6 8.3-22 22-3.4-13.7-8.3-18.6-22-22 13.7-3.4 18.6-8.3 22-22Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M49 7v12M43 13h12M12 46v9M7.5 50.5h9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" opacity=".7" />
              <circle cx="32" cy="30" r="2.8" fill="currentColor" opacity=".9" />
            </svg>
          </motion.span>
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
