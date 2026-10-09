/**
 * Dias úteis da operação: segunda a sexta, exceto os feriados nacionais e bancários
 * (o calendário nacional que os bancos seguem). É a mesma regra de public.feriado_nacional
 * e public.adicionar_dias_uteis no banco (migration_142); mudar uma exige mudar a outra.
 *
 * Datas são civis (AAAA-MM-DD), sem fuso.
 */
import { adicionarDiasCivil, ordinalDataCivil } from "./dataCivil";

const cachePorAno = new Map<number, Map<string, string>>();

function iso(ano: number, mes: number, dia: number) {
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
}

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function domingoDePascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(ano, mes, dia);
}

/** Feriados nacionais e bancários do ano, por data. */
export function feriadosDoAno(ano: number): Map<string, string> {
  const pronto = cachePorAno.get(ano);
  if (pronto) return pronto;
  const pascoa = domingoDePascoa(ano);
  const feriados = new Map<string, string>([
    [iso(ano, 1, 1), "Confraternização Universal"],
    [adicionarDiasCivil(pascoa, -48), "Carnaval"],
    [adicionarDiasCivil(pascoa, -47), "Carnaval"],
    [adicionarDiasCivil(pascoa, -2), "Sexta-feira Santa"],
    [iso(ano, 4, 21), "Tiradentes"],
    [iso(ano, 5, 1), "Dia do Trabalho"],
    [adicionarDiasCivil(pascoa, 60), "Corpus Christi"],
    [iso(ano, 9, 7), "Independência do Brasil"],
    [iso(ano, 10, 12), "Nossa Senhora Aparecida"],
    [iso(ano, 11, 2), "Finados"],
    [iso(ano, 11, 15), "Proclamação da República"],
    [iso(ano, 12, 25), "Natal"],
  ]);
  // Feriado nacional desde 2024 (Lei 14.759/2023).
  if (ano >= 2024) feriados.set(iso(ano, 11, 20), "Dia Nacional de Zumbi e da Consciência Negra");
  cachePorAno.set(ano, feriados);
  return feriados;
}

export function ehFeriado(data: string): boolean {
  ordinalDataCivil(data);
  return feriadosDoAno(Number(data.slice(0, 4))).has(data);
}

export function ehDiaUtil(data: string): boolean {
  const diaSemana = new Date(`${data}T12:00:00Z`).getUTCDay();
  return diaSemana !== 0 && diaSemana !== 6 && !ehFeriado(data);
}

/** Primeiro dia útil depois de `data` (nunca a própria data). */
export function proximoDiaUtil(data: string): string {
  let atual = adicionarDiasCivil(data, 1);
  while (!ehDiaUtil(atual)) atual = adicionarDiasCivil(atual, 1);
  return atual;
}

/** A própria data, se for dia útil; senão, o primeiro dia útil seguinte. */
export function diaUtilEmOuApos(data: string): string {
  return ehDiaUtil(data) ? data : proximoDiaUtil(data);
}

export function adicionarDiasUteis(data: string, dias: number): string {
  let atual = data;
  for (let i = 0; i < Math.max(0, Math.trunc(dias)); i++) atual = proximoDiaUtil(atual);
  return atual;
}

/** Dias úteis depois de `inicio` até `fim`, inclusive. Zero se `fim` não for posterior. */
export function diasUteisEntre(inicio: string, fim: string): number {
  let total = 0;
  for (let atual = adicionarDiasCivil(inicio, 1); ordinalDataCivil(atual) <= ordinalDataCivil(fim); atual = adicionarDiasCivil(atual, 1)) {
    if (ehDiaUtil(atual)) total += 1;
  }
  return total;
}
