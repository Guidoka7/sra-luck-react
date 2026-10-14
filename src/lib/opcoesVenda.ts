export const BANCOS_PERFIL = ["Sicredi", "Sicredi Luck", "BRB", "BRB Online", "Banco do Brasil", "Banco do Brasil online", "Santander", "Gerencia"];
export type OpcoesVenda = { bancos: string[]; vendedoras: string[]; origens: string[] };
export const chaveOpcaoVenda = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
export function unirOpcoesVenda(...listas: readonly unknown[][]): string[] {
 const seen = new Set<string>(); const result: string[] = [];
 for (const lista of listas) for (const item of lista) {
  if (typeof item !== "string") continue;
  const value = item.trim().replace(/\s+/g, " "); const key = chaveOpcaoVenda(value);
  if (value && !seen.has(key)) { seen.add(key); result.push(value); }
 }
 return result;
}
export function validarCamposVenda(body: Record<string, unknown>): { patch: Record<string, string | null>; erro?: string } {
 const patch: Record<string, string | null> = {};
 for (const [key, column] of [["banco", "banco"], ["origemVenda", "origem_venda"], ["consultora", "consultora"]]) {
  if (body[key] === undefined) continue;
  if (body[key] !== null && typeof body[key] !== "string") return { patch: {}, erro: "Informe um texto válido para banco, origem e vendedora." };
  const value = String(body[key] ?? "").trim();
  if (value.length > 240 || /[\u0000-\u001f\u007f]/.test(value)) return { patch: {}, erro: "Banco, origem e vendedora devem ter até 240 caracteres, sem caracteres de controle." };
  patch[column] = value || null;
 }
 return { patch };
}
