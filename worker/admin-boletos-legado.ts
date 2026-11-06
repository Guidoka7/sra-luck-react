import { adminFinanceiro } from "./admin-financeiro";
import type { Env } from "./supabase";

/**
 * Rotas legadas de baixa de parcelas (achado SL-07 da auditoria de 06/11/2026).
 *
 * `PATCH /api/admin/boletos/:id` e `PATCH /api/admin/boletos/lote` gravavam o
 * status da parcela direto na tabela: "confirmar" marcava `pago` sem
 * `financeiro_recebimentos` nem auditoria, qualquer outro valor de `status` era
 * aceito e o lote não tinha limite. O caminho autoritativo é o Financeiro
 * Unificado (`worker/admin-financeiro.ts`), com RPCs idempotentes e auditadas:
 * - baixa manual: POST /api/admin/financeiro/recebiveis/:id/baixa (financeiro_baixar_boleto);
 * - validação de comprovante: POST /api/admin/financeiro/validacoes/:id/(confirmar|rejeitar)
 *   (financeiro_validar_comprovante).
 *
 * O único consumidor restante é a rejeição de comprovante do drawer legado
 * (`src/components/admin/ClienteDrawer.tsx`, aberto pelo funil de
 * `/admin/financeiro/avancado`). Por isso "rejeitar" continua aceito, mas é
 * encaminhado à mesma rota do Financeiro: mesma permissão, motivo obrigatório,
 * exige status pendente_confirmacao e grava recebimento rejeitado + log.
 * Os demais usos respondem 410.
 */

export const ROTA_BAIXA_AUDITADA = "POST /api/admin/financeiro/recebiveis/:id/baixa";
export const ROTA_VALIDACAO_AUDITADA = "POST /api/admin/financeiro/validacoes/:id/confirmar";
const CODIGO = "ROTA_LEGADA_DESATIVADA";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function texto(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

async function lerBody(request: Request): Promise<Record<string, unknown>> {
  try { return await request.json() as Record<string, unknown>; } catch { return {}; }
}

/** Reaproveita o fluxo auditado do Financeiro com uma requisição interna (mesmo padrão de encaminharParcelas). */
async function encaminharRejeicao(request: Request, env: Env, boletoId: string, b: Record<string, unknown>) {
  const url = new URL(request.url);
  url.pathname = `/api/admin/financeiro/validacoes/${encodeURIComponent(boletoId)}/rejeitar`;
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.set("Content-Type", "application/json");
  const payload = {
    observacao: texto(b.observacao) || texto(b.observacoes),
    // A RPC também trava pelo status (pendente_confirmacao), então uma segunda tentativa sem chave não duplica.
    idempotencyKey: texto(b.idempotencyKey) || `legado-rejeitar:${boletoId}:${crypto.randomUUID()}`,
  };
  const resposta = await adminFinanceiro(new Request(url.toString(), { method: "POST", headers, body: JSON.stringify(payload) }), env);
  return resposta ?? json({ erro: "Não foi possível rejeitar o comprovante agora." }, 503);
}

export async function adminBoletosLegado(request: Request, env: Env, path: string): Promise<Response | null> {
  if (request.method !== "PATCH") return null;
  // Antes do /:id, que também casaria com "lote".
  if (path === "/api/admin/boletos/lote") {
    return json({
      erro: "A baixa em lote foi desativada porque marcava parcelas como pagas sem registrar o recebimento nem a auditoria. Registre cada pagamento pela baixa manual do Financeiro.",
      codigo: CODIGO,
      rotaAuditada: ROTA_BAIXA_AUDITADA,
    }, 410);
  }
  const match = path.match(/^\/api\/admin\/boletos\/([^/]+)$/);
  if (!match) return null;
  const boletoId = decodeURIComponent(match[1]);
  const b = await lerBody(request);
  if (b.acao === "rejeitar") return encaminharRejeicao(request, env, boletoId, b);
  if (b.acao === "confirmar") {
    return json({
      erro: "Confirmar pagamento por esta rota foi desativado. Use a validação de comprovante ou a baixa manual do Financeiro, que registram o recebimento e a auditoria.",
      codigo: CODIGO,
      rotasAuditadas: [ROTA_VALIDACAO_AUDITADA, ROTA_BAIXA_AUDITADA],
    }, 410);
  }
  return json({
    erro: "Alterar o status da parcela por esta rota foi desativado. Use as ações do Financeiro (baixa manual ou validação de comprovante).",
    codigo: CODIGO,
    rotasAuditadas: [ROTA_VALIDACAO_AUDITADA, ROTA_BAIXA_AUDITADA],
  }, 410);
}
