/**
 * Link `tel:` do telefone de atendimento configurado pela equipe
 * (`configuracoes.telefone_contato`, exposto em GET /api/cliente/config).
 * Devolve `null` quando não há número discável: o app esconde a ação em vez
 * de exibir um número inventado.
 */
export function hrefTelefone(telefone: string | null | undefined): string | null {
  const numero = String(telefone ?? "").trim();
  const digitos = numero.replace(/\D/g, "");
  if (digitos.length < 8) return null;
  return `tel:${numero.startsWith("+") ? "+" : ""}${digitos}`;
}