import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp, Heart } from "lucide-react";
import { percentualNecessario } from "@/lib/utils";

type ProgressoPagamento = {
  /** `null` quando o contrato ainda não tem plano cadastrado. */
  quantidade_parcelas: number | null;
  porcentagem_pagamento: number;
  parcelas_pagas: number;
  /** Mesma regra (RPC `pode_agendar`) que libera o botão "Solicitar liberação financeira". */
  pode_agendar?: boolean;
  boletos?: unknown[];
};

function getProgressoCorClass(porcentagem: number, necessario: number, atingiu: boolean) {
  if (porcentagem >= 100) return "bg-success";
  if (atingiu) return "bg-success/70";
  if (porcentagem >= necessario * 0.65) return "bg-gold";
  if (porcentagem >= necessario * 0.4) return "bg-gold/60";
  return "bg-clay/40";
}

/**
 * Texto do acompanhamento. Atingir o percentual mínimo NÃO libera a agenda: o fluxo
 * real é percentual mínimo → liberação financeira (solicitada na aba Agenda) →
 * levantamento e quitação → termos → agenda cirúrgica (docs/BUSINESS-RULES.md §11–12).
 */
export function mensagemProgresso({ porcentagem, pagas, total, necessario, atingiu, liberacaoSolicitada }: {
  porcentagem: number;
  pagas: number;
  total: number;
  necessario: number;
  atingiu: boolean;
  liberacaoSolicitada: boolean;
}) {
  const proximoPasso = liberacaoSolicitada
    ? "Sua liberação financeira já foi solicitada: acompanhe as próximas etapas na aba Agenda."
    : "Próximo passo: solicitar a liberação financeira na aba Agenda.";
  if (porcentagem >= 100) return `🎉 Parabéns! Todas as parcelas do seu plano foram pagas. ${proximoPasso}`;
  if (atingiu) {
    const restantes = Math.max(0, total - pagas);
    const falta = restantes === 0 ? "" : restantes === 1 ? " Falta 1 parcela para quitar o contrato." : ` Faltam ${restantes} parcelas para quitar o contrato.`;
    return `✨ Você atingiu o percentual mínimo de parcelas pagas (${porcentagem}%). ${proximoPasso}${falta}`;
  }
  if (porcentagem >= necessario * 0.65) return `🎯 Você está em ${porcentagem}%. São necessários ${necessario}% para solicitar a liberação financeira.`;
  return `Vamos lá! Você está em ${porcentagem}%. São necessários ${necessario}% para solicitar a liberação financeira — envie seus comprovantes para acelerar.`;
}

export function PagamentoProgressBar({ procedimento, liberacaoSolicitada = false }: { procedimento?: string | null; liberacaoSolicitada?: boolean }) {
  const [progresso, setProgresso] = useState<ProgressoPagamento | null>(null);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let ativo = true;

    async function carregar() {
      try {
        const resposta = await fetch("/api/cliente/boletos", { cache: "no-store" });
        if (!resposta.ok) return;
        const dados = (await resposta.json()) as ProgressoPagamento;
        if (ativo) setProgresso(dados);
      } catch {
        // A listagem de parcelas continua funcionando mesmo se a barra não carregar.
      }
    }

    void carregar();
    const timer = window.setInterval(() => void carregar(), 30_000);
    return () => {
      ativo = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!progresso) return null;

  // Sem plano e sem parcelas não há progresso a mostrar (nem percentual mínimo a inventar).
  const total = progresso.quantidade_parcelas || progresso.boletos?.length || 0;
  if (total <= 0) return null;
  const pagas = progresso.parcelas_pagas || 0;
  const porcentagem = Math.max(0, Math.min(100, Math.round(progresso.porcentagem_pagamento || 0)));
  const necessario = percentualNecessario(total);
  const atingiu = typeof progresso.pode_agendar === "boolean" ? progresso.pode_agendar : porcentagem >= necessario;

  return (
    <div className="px-5 pt-[12px]">
      <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-rose/10">
              <Heart className="h-3.5 w-3.5 fill-rose text-rose" />
            </span>
            <p className="min-w-0 text-[12.5px] font-semibold leading-[1.35] text-burgundy">
              {procedimento ? `Cada parcela aproxima você do seu grande sonho: ${procedimento}.` : "Cada parcela aproxima você do seu tão sonhado procedimento."}
            </p>
          </div>
          <span className="flex-none text-[18px] font-bold leading-none text-gold">{porcentagem}%</span>
        </div>

        <button type="button" onClick={() => setAberto((valor) => !valor)} className="w-full rounded-xl text-left">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-clay/20">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${porcentagem}%` }}
              transition={{ duration: 0.65 }}
              className={`h-full ${getProgressoCorClass(porcentagem, necessario, atingiu)}`}
            />
          </div>
          <p className="mt-1.5 flex items-center justify-center gap-1 text-[10px] text-clay/50">
            {aberto ? "Ocultar acompanhamento" : "Ver acompanhamento"}
            {aberto ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </p>
        </button>

        <AnimatePresence initial={false}>
          {aberto && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="space-y-2 border-t border-clay/10 pt-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-clay/60"><strong className="text-burgundy">{pagas}</strong> de <strong>{total}</strong> parcelas pagas</span>
                  {atingiu && <span className="text-success">✓ Percentual mínimo atingido</span>}
                </div>
                <div className="rounded-lg bg-bloom/50 px-3 py-2 text-center text-[11px] leading-relaxed text-burgundy">
                  {mensagemProgresso({ porcentagem, pagas, total, necessario, atingiu, liberacaoSolicitada })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
