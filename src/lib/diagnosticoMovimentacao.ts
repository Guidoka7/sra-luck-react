import { disponibilidadeFluxo, type FluxoContexto, type FluxoReal } from "./fluxoEtapa";
import { pendenciasParaFluxo, type PendenciaFluxo, type FatosFluxo } from "./revisaoGuiadaFluxo";

export type DiagnosticoMovimentacao = {
  motivos: string[];
  pendencias: { id: PendenciaFluxo; titulo: string }[];
  podeContinuar: boolean;
};

/**
 * Mesma regra de conferência usada pelo modal e pelo servidor: fatos efetivamente
 * persistidos, justificativa e compatibilidade com o cartão real do aplicativo.
 * A confirmação ainda é revalidada no backend para evitar condições de corrida.
 */
export function diagnosticarMovimentacao(args: {
  restaurar: boolean;
  destino: string | null;
  fluxo: FluxoReal | null;
  motivo: string;
  dados: (FluxoContexto & FatosFluxo) | null;
  semMudanca: boolean;
}): DiagnosticoMovimentacao {
  const { restaurar, destino, fluxo, motivo, dados, semMudanca } = args;
  const motivos: string[] = [];

  if (!restaurar && !destino) motivos.push("Escolha a etapa para a qual deseja direcionar a cliente.");
  if (!restaurar && !fluxo) motivos.push("Selecione o processo que deverá aparecer no aplicativo.");
  if (motivo.trim().length < 15) motivos.push("Preencha a justificativa administrativa com pelo menos 15 caracteres.");
  if (motivo.trim().length > 500) motivos.push("Reduza a justificativa para até 500 caracteres.");
  if (semMudanca) motivos.push("Esta etapa, o processo e a visibilidade da agenda já estão definidos. Escolha uma alteração diferente.");

  const pendencias = !restaurar && fluxo && dados
    ? pendenciasParaFluxo(fluxo, dados).filter(p => !p.concluida).map(p => ({ id: p.id, titulo: p.titulo }))
    : [];

  if (!restaurar && !dados) motivos.push("A conferência financeira ainda não foi carregada. Atualize a consulta.");
  if (pendencias.length) motivos.push("Existem pendências sem confirmação no banco: " + pendencias.map(p => p.titulo).join("; ") + ".");
  if (!restaurar && fluxo && dados) {
    const incompatibilidade = disponibilidadeFluxo(fluxo, dados);
    if (incompatibilidade) motivos.push("O processo escolhido não corresponde à situação atual: " + incompatibilidade);
  }
  return { motivos, pendencias, podeContinuar: motivos.length === 0 };
}
