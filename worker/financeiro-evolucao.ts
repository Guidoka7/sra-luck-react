/**
 * Agregação por competência sem misturar mês de vencimento com mês de pagamento.
 * Os valores previstos pertencem ao mês do vencimento; realizados ao mês de
 * recebimento. Não modifica a receita calculada nem valores dos boletos.
 */
export type EvolucaoFinanceira = {
  previsto: number;
  realizado: number;
  vencido: number;
  receitaRealizada: number;
  receitaFutura: number;
};

export type MovimentoEvolucao = {
  vencimento: string | null;
  dataRecebida: string | null;
  emPeriodo: boolean;
  recebidoNoPeriodo: boolean;
  valorPrevisto: number;
  valorRealizado: number;
  vencido: boolean;
  receitaFutura: number;
  receitaRealizada: number;
};

function linha(mapa: Map<string, EvolucaoFinanceira>, chave: string) {
  const atual = mapa.get(chave) ?? {
    previsto: 0, realizado: 0, vencido: 0,
    receitaRealizada: 0, receitaFutura: 0,
  };
  mapa.set(chave, atual);
  return atual;
}

export function registrarEvolucaoFinanceira(mapa: Map<string, EvolucaoFinanceira>, movimento: MovimentoEvolucao) {
  if (movimento.emPeriodo && movimento.vencimento) {
    const atual = linha(mapa, movimento.vencimento.slice(0, 7));
    atual.previsto += movimento.valorPrevisto;
    if (movimento.vencido) atual.vencido += movimento.valorPrevisto;
    atual.receitaFutura += movimento.receitaFutura;
  }
  if (movimento.recebidoNoPeriodo && movimento.dataRecebida) {
    const atual = linha(mapa, movimento.dataRecebida.slice(0, 7));
    atual.realizado += movimento.valorRealizado;
    atual.receitaRealizada += movimento.receitaRealizada;
  }
}
