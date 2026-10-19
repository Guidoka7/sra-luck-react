import { hojeSaoPaulo } from "../src/lib/dataCivil";
export type AppAccessRequirementKey = "nome" | "cpf" | "data_nascimento" | "financeiro" | "procedimento" | "data_fechamento";

export interface AppAccessRequirementsInput {
  name?: string | null;
  cpf?: string | null;
  birthDate?: string | null;
  closingDate?: string | null;
  installmentCount?: number | null;
  procedure?: string | null;
}

/**
 * Requisitos opcionais (regras_operacionais, alteráveis só pelo Dev).
 * CPF válido, data de nascimento e fechamento do contrato são sempre exigidos.
 */
export interface AppAccessOptions {
  requireFinancial?: boolean;
  requireProcedure?: boolean;
}

export interface AppAccessRequirements {
  hasName: boolean;
  hasCpf: boolean;
  hasBirthDate: boolean;
  hasFinancial: boolean;
  hasClosingDate: boolean;
  canRelease: boolean;
  missing: AppAccessRequirementKey[];
}

export function cpfValido(valorBruto: string): boolean {
  const cpf = String(valorBruto ?? "").replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const digito = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };

  return digito(cpf.slice(0, 9), 10) === Number(cpf[9])
    && digito(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

const DATA_NASCIMENTO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function dataIsoReal(valor: string): boolean {
  const m = DATA_NASCIMENTO_ISO.exec(valor);
  if (!m) return false;
  const ano = Number(m[1]), mes = Number(m[2]), dia = Number(m[3]);
  if (ano < 1 || mes < 1 || mes > 12 || dia < 1) return false;
  const bissexto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0);
  const diasMes = [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dia <= diasMes[mes - 1];
}

/** Data de nascimento persistida em ISO (AAAA-MM-DD), existente e nunca futura. */
export function dataNascimentoValida(valorBruto: string | null | undefined, hojeIso = hojeSaoPaulo()): boolean {
  const valor = String(valorBruto ?? "").trim();
  if (!dataIsoReal(valor) || !dataIsoReal(hojeIso)) return false;
  return valor <= hojeIso;
}

export function getAppAccessRequirements(input: AppAccessRequirementsInput, hojeIso?: string, opcoes: AppAccessOptions = {}): AppAccessRequirements {
  const exigeFinanceiro = opcoes.requireFinancial ?? true;
  const exigeProcedimento = opcoes.requireProcedure ?? false;
  const hasName = Boolean(input.name?.trim());
  const hasCpf = Boolean(input.cpf?.trim()) && cpfValido(input.cpf ?? "");
  const hasBirthDate = dataNascimentoValida(input.birthDate, hojeIso);
  const hasClosingDate = dataNascimentoValida(input.closingDate, hojeIso);
  const hasFinancial = Number(input.installmentCount ?? 0) > 0;
  const hasProcedure = Boolean(input.procedure?.trim());

  const missing: AppAccessRequirementKey[] = [];
  if (!hasName) missing.push("nome");
  if (!hasCpf) missing.push("cpf");
  if (!hasBirthDate) missing.push("data_nascimento");
  if (!hasClosingDate) missing.push("data_fechamento");
  if (exigeFinanceiro && !hasFinancial) missing.push("financeiro");
  if (exigeProcedimento && !hasProcedure) missing.push("procedimento");

  return { hasName, hasCpf, hasBirthDate, hasFinancial, hasClosingDate, canRelease: missing.length === 0, missing };
}
