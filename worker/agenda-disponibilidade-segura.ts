import { dataCivilValida } from "../src/lib/dataCivil";

export interface DataCirurgicaDisponivel {
  id: string;
  data: string;
  vagas_totais: number;
}

/**
 * Segurança da lista exibida: ausência de uma confirmação do banco nunca
 * significa comprometimento zero, capacidade livre ou ausência de piso.
 * A RPC de reserva segue sendo a fonte de verdade transacional.
 */
export function filtrarDatasCirurgiaConfirmadas(
  datas: DataCirurgicaDisponivel[],
  ocupacao: Map<string, number>,
  comprometidoPorMes: Map<string, number>,
  primeiraData: string | null,
  cartaDeCredito: number,
  tetoMensal: number,
  consultasOk: boolean,
): Array<{ id: string; data: string; vagasRestantes: number }> {
  if (!consultasOk || (primeiraData !== null && !dataCivilValida(primeiraData))
    || !Number.isFinite(cartaDeCredito) || cartaDeCredito < 0
    || !Number.isFinite(tetoMensal) || tetoMensal <= 0) return [];

  return datas
    .filter((d) => dataCivilValida(d.data) && (!primeiraData || d.data >= primeiraData))
    .filter((d) => {
      const ocupadoNoMes = comprometidoPorMes.get(d.data.slice(0, 7));
      return ocupadoNoMes !== undefined && Number.isFinite(ocupadoNoMes) && ocupadoNoMes >= 0
        && ocupadoNoMes + cartaDeCredito <= tetoMensal;
    })
    .map((d) => ({
      id: d.id,
      data: d.data,
      vagasRestantes: Math.max(0, Number(d.vagas_totais ?? 1) - (ocupacao.get(d.data) ?? 0)),
    }))
    .filter((d) => Number.isFinite(d.vagasRestantes) && d.vagasRestantes > 0);
}
