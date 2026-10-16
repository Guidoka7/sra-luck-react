/**
 * Preserva apenas destinos internos conhecidos entre login e área da cliente.
 * Nunca aceita returnTo/url externo, preview ou ação sem ID de parcela válido.
 */
const DESTINOS = new Set(["agenda", "parcelas", "pagamentos", "financeiro", "clube", "premios", "jornada"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function clientSettingsDestination(path: "/login" | "/agenda", search: string): string {
  const origem = new URLSearchParams(search);
  if (origem.get("configuracoes") === "app") return `${path}?configuracoes=app`;

  const destino = origem.get("destino") ?? "";
  if (!DESTINOS.has(destino)) return path;
  const seguro = new URLSearchParams({ destino });
  const financeiro = ["parcelas", "pagamentos", "financeiro"].includes(destino);
  const acao = origem.get("acao") ?? "";
  const parcelaId = origem.get("parcelaId") ?? "";
  if (financeiro && ["pagar", "comprovante", "detalhes"].includes(acao) && UUID.test(parcelaId)) {
    seguro.set("parcelaId", parcelaId);
    seguro.set("acao", acao);
  }
  return `${path}?${seguro.toString()}`;
}
