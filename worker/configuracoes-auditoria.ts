/**
 * Auditoria das Configurações gerais (achado SL-06 da auditoria de 06/11/2026).
 *
 * A chave PIX e o QR Code gravados em `configuracoes` são exibidos às clientes
 * como destino de pagamento (`worker/client-config.ts`). Trocar qualquer um dos
 * dois sem rastro permitiria desviar pagamentos. Por isso:
 * - toda alteração de configuração gera uma linha em `logs_alteracoes`, com o
 *   valor anterior e o novo de cada campo alterado;
 * - o QR Code nunca é copiado para a auditoria: guardamos só tamanho e SHA-256;
 * - a troca da chave PIX ou do QR Code exige confirmação explícita
 *   (`confirmarAlteracaoPix: true`); sem ela o Worker responde 409.
 *
 * Funções sem acesso ao banco, para manter o handler de `worker/admin-api.ts`
 * curto e testável.
 */

type Linha = Record<string, unknown>;

export const CAMPOS_PIX = ["pix_chave", "pix_qrcode_base64"] as const;
export const CODIGO_CONFIRMACAO_PIX = "CONFIRMACAO_PIX_NECESSARIA";

export type AlteracaoConfiguracao = { campo: string; antes: unknown; depois: unknown };

export type ResumoAlteracaoPix = {
  chaveAnterior: string;
  chaveNova: string;
  chaveAlterada: boolean;
  /** null quando o QR Code não muda. */
  qrCode: "adicionado" | "substituido" | "removido" | null;
};

function mesmoValor(antes: unknown, depois: unknown): boolean {
  if (typeof depois === "number") return antes !== null && antes !== undefined && antes !== "" && Number(antes) === depois;
  if (typeof depois === "boolean") return antes === depois;
  // Texto: ausência e texto vazio significam o mesmo "não configurado".
  return String(antes ?? "") === String(depois ?? "");
}

/** Campos que o patch realmente altera em relação à linha atual. */
export function alteracoesConfiguracao(atual: Linha | null | undefined, patch: Linha): AlteracaoConfiguracao[] {
  return Object.keys(patch)
    .filter((campo) => campo !== "updated_at")
    .filter((campo) => !mesmoValor(atual?.[campo], patch[campo]))
    .map((campo) => ({ campo, antes: atual?.[campo] ?? null, depois: patch[campo] }));
}

/** Resumo da troca de PIX mostrado na confirmação; null quando nem chave nem QR mudam. */
export function resumoAlteracaoPix(alteracoes: AlteracaoConfiguracao[]): ResumoAlteracaoPix | null {
  const chave = alteracoes.find((a) => a.campo === "pix_chave");
  const qr = alteracoes.find((a) => a.campo === "pix_qrcode_base64");
  if (!chave && !qr) return null;
  const qrAntes = String(qr?.antes ?? "");
  const qrDepois = String(qr?.depois ?? "");
  return {
    chaveAnterior: String(chave?.antes ?? ""),
    chaveNova: String(chave?.depois ?? ""),
    chaveAlterada: Boolean(chave),
    qrCode: !qr ? null : !qrAntes ? "adicionado" : !qrDepois ? "removido" : "substituido",
  };
}

async function resumoQrCode(valor: unknown): Promise<{ tamanho: number; sha256: string } | null> {
  const texto = typeof valor === "string" ? valor : "";
  if (!texto) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  const sha256 = Array.from(new Uint8Array(digest)).map((v) => v.toString(16).padStart(2, "0")).join("");
  return { tamanho: texto.length, sha256 };
}

async function valorAuditavel(campo: string, valor: unknown): Promise<unknown> {
  return campo === "pix_qrcode_base64" ? resumoQrCode(valor) : valor ?? null;
}

/** Detalhes gravados em `logs_alteracoes.detalhes`: antes/depois só dos campos alterados. */
export async function detalhesAuditoriaConfiguracao(alteracoes: AlteracaoConfiguracao[]) {
  const antes: Linha = {};
  const depois: Linha = {};
  for (const alteracao of alteracoes) {
    antes[alteracao.campo] = await valorAuditavel(alteracao.campo, alteracao.antes);
    depois[alteracao.campo] = await valorAuditavel(alteracao.campo, alteracao.depois);
  }
  const alteracaoPix = alteracoes.some((a) => (CAMPOS_PIX as readonly string[]).includes(a.campo));
  return { campos: alteracoes.map((a) => a.campo), antes, depois, alteracao_pix: alteracaoPix };
}
