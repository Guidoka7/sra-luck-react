/**
 * Regra de atraso dos boletos Sra. Luck.
 *
 * Instrução bancária canônica:
 * - mora diária de 0,20%;
 * - multa única de 2,00% após o vencimento.
 *
 * Vencimento em sábado, domingo ou feriado pode ser pago no primeiro dia útil
 * seguinte sem encargos, como a Lei 7.089/1983 exige dos bancos. Pago depois
 * disso, multa e juros contam do vencimento original.
 *
 * O cálculo usa data civil de Brasília/São Paulo para não depender do timezone
 * do navegador ou do runtime serverless.
 */
import { hojeSaoPaulo, ordinalDataCivil } from "../dataCivil";
import { diaUtilEmOuApos } from "../diasUteis";

export const JUROS_MORA_DIARIO = 0.002;
export const MULTA_ATRASO = 0.02;

export function calcularEncargosAtraso(valor: number, vencimentoIso: string, hojeIso = hojeSaoPaulo()) {
  const nominal = Number(valor);
  if (!Number.isFinite(nominal) || nominal < 0) throw new Error("VALOR_INVALIDO");
  const vencimento = String(vencimentoIso).slice(0, 10);
  const hoje = ordinalDataCivil(hojeIso);
  const diasEmAtraso = hoje <= ordinalDataCivil(diaUtilEmOuApos(vencimento)) ? 0 : hoje - ordinalDataCivil(vencimento);
  const juros = diasEmAtraso > 0 ? nominal * diasEmAtraso * JUROS_MORA_DIARIO : 0;
  const multa = diasEmAtraso > 0 ? nominal * MULTA_ATRASO : 0;
  return {
    diasEmAtraso,
    juros,
    multa,
    encargos: juros + multa,
    valorAtualizado: nominal + juros + multa,
  };
}
