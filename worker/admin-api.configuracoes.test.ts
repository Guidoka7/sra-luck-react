import { beforeEach, describe, expect, it, vi } from "vitest";
import { alteracoesConfiguracao, detalhesAuditoriaConfiguracao, resumoAlteracaoPix } from "./configuracoes-auditoria";

const state = vi.hoisted(() => ({
  allowed: true,
  config: {} as Record<string, unknown>,
  logs: [] as Record<string, any>[],
  updates: [] as Record<string, any>[],
  falharLog: false,
  falharUpdate: false,
}));

vi.mock("./session", () => ({ getCookie: () => "session", verificarTokenAdmin: async () => ({ adminId: "auth-staff" }) }));
vi.mock("./admin-auth", () => ({
  PERMISSOES_ADMIN: { CONFIGURACOES_GERENCIAR: "configuracoes.gerenciar" },
  buscarColaboradorAdminAtivo: async () => ({ id: "colab-1" }),
  temPermissaoAdmin: () => state.allowed,
}));
vi.mock("./supabase", () => ({
  createServiceSupabaseClient: () => ({
    from: (table: string) => {
      let op: "select" | "insert" | "update" = "select";
      let valor: any = null;
      const q: any = {
        select: () => q,
        eq: () => q,
        insert: (v: any) => { op = "insert"; valor = v; return q; },
        update: (v: any) => { op = "update"; valor = v; return q; },
        single: async () => {
          if (table === "logs_alteracoes" && op === "insert") {
            if (state.falharLog) return { data: null, error: { message: "falha" } };
            state.logs.push(valor);
            return { data: { id: `log-${state.logs.length}` }, error: null };
          }
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === "configuracoes" && op === "update") {
            if (state.falharUpdate) return { data: null, error: { message: "falha ao gravar" } };
            state.updates.push(valor);
            state.config = { ...state.config, ...valor };
            return { data: state.config, error: null };
          }
          if (table === "configuracoes") return { data: state.config, error: null };
          return { data: null, error: null };
        },
        then: (resolve: any) => {
          if (table === "logs_alteracoes" && op === "insert") state.logs.push(valor);
          return Promise.resolve({ data: null, error: null }).then(resolve);
        },
      };
      return q;
    },
  }),
}));

import { adminApi } from "./admin-api";

const env = { CLIENTE_SESSION_SECRET: "test-only-secret" } as any;
const patch = (body: unknown) => adminApi(new Request("https://test.local/api/admin/configuracoes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env);
const QR_ANTIGO = "data:image/png;base64,QUFBQQ==";
const QR_NOVO = "data:image/png;base64,QkJCQg==";

beforeEach(() => {
  state.allowed = true;
  state.config = { id: 1, pix_chave: "chave-antiga@sraluck.com.br", pix_qrcode_base64: QR_ANTIGO, pix_desconto_percentual: 5, telefone_contato: "(61) 0000-0000", meta_orcamento_mensal: 100000 };
  state.logs = [];
  state.updates = [];
  state.falharLog = false;
  state.falharUpdate = false;
});

describe("SL-06: auditoria das configurações", () => {
  it("compara só o que mudou e trata vazio/nulo e números equivalentes como iguais", () => {
    const alteracoes = alteracoesConfiguracao({ pix_chave: null, meta_orcamento_mensal: "100000", telefone_contato: "1" }, { pix_chave: "", meta_orcamento_mensal: 100000, telefone_contato: "2", updated_at: "agora" });
    expect(alteracoes).toEqual([{ campo: "telefone_contato", antes: "1", depois: "2" }]);
  });

  it("resume a troca de PIX (chave e QR Code)", () => {
    expect(resumoAlteracaoPix([{ campo: "pix_chave", antes: "a", depois: "b" }])).toEqual({ chaveAnterior: "a", chaveNova: "b", chaveAlterada: true, qrCode: null });
    expect(resumoAlteracaoPix([{ campo: "pix_qrcode_base64", antes: "", depois: QR_NOVO }])?.qrCode).toBe("adicionado");
    expect(resumoAlteracaoPix([{ campo: "pix_qrcode_base64", antes: QR_ANTIGO, depois: "" }])?.qrCode).toBe("removido");
    expect(resumoAlteracaoPix([{ campo: "telefone_contato", antes: "1", depois: "2" }])).toBeNull();
  });

  it("nunca copia o QR Code para a auditoria: guarda tamanho e SHA-256", async () => {
    const detalhes = await detalhesAuditoriaConfiguracao([{ campo: "pix_qrcode_base64", antes: QR_ANTIGO, depois: QR_NOVO }]);
    expect(JSON.stringify(detalhes)).not.toContain("base64,");
    expect(detalhes.depois.pix_qrcode_base64).toEqual({ tamanho: QR_NOVO.length, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(detalhes.alteracao_pix).toBe(true);
  });

  it("recusa trocar a chave PIX sem confirmação explícita e não grava nada", async () => {
    const r = await patch({ pixChave: "chave-nova@exemplo.com", pixQrCodeBase64: QR_ANTIGO, pixDescontoPercentual: 5 });
    expect(r?.status).toBe(409);
    const body = await r!.json() as any;
    expect(body.codigo).toBe("CONFIRMACAO_PIX_NECESSARIA");
    expect(body.pix).toEqual({ chaveAnterior: "chave-antiga@sraluck.com.br", chaveNova: "chave-nova@exemplo.com", chaveAlterada: true, qrCode: null });
    expect(state.updates).toEqual([]);
    expect(state.logs).toEqual([]);
  });

  it("recusa trocar só o QR Code sem confirmação", async () => {
    const r = await patch({ pixChave: "chave-antiga@sraluck.com.br", pixQrCodeBase64: QR_NOVO });
    expect(r?.status).toBe(409);
    expect(((await r!.json()) as any).pix.qrCode).toBe("substituido");
    expect(state.updates).toEqual([]);
  });

  it("com confirmação, audita antes/depois da chave e o hash do QR, depois grava", async () => {
    const r = await patch({ pixChave: " chave-nova@exemplo.com ", pixQrCodeBase64: QR_NOVO, pixDescontoPercentual: 5, confirmarAlteracaoPix: true });
    expect(r?.status).toBe(200);
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]).toMatchObject({ pix_chave: "chave-nova@exemplo.com", pix_qrcode_base64: QR_NOVO });
    expect(state.logs).toHaveLength(1);
    const log = state.logs[0];
    expect(log).toMatchObject({ usuario: "admin:auth-staff", acao: "alterou_pix_configuracoes", entidade: "configuracoes", entidade_id: "1" });
    expect(log.detalhes.campos).toEqual(["pix_chave", "pix_qrcode_base64"]);
    expect(log.detalhes.antes.pix_chave).toBe("chave-antiga@sraluck.com.br");
    expect(log.detalhes.depois.pix_chave).toBe("chave-nova@exemplo.com");
    expect(log.detalhes.confirmacao_explicita).toBe(true);
    expect(JSON.stringify(log)).not.toContain("base64,");
  });

  it("salvar o PIX sem mudar chave nem QR não pede confirmação; o desconto é auditado", async () => {
    const r = await patch({ pixChave: "chave-antiga@sraluck.com.br", pixQrCodeBase64: QR_ANTIGO, pixDescontoPercentual: 10 });
    expect(r?.status).toBe(200);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ acao: "alterou_configuracoes", detalhes: { campos: ["pix_desconto_percentual"], antes: { pix_desconto_percentual: 5 }, depois: { pix_desconto_percentual: 10 }, alteracao_pix: false } });
  });

  it("outras configurações (contato, orçamento) também ficam na auditoria", async () => {
    const r = await patch({ telefoneContato: "(61) 9999-9999", metaOrcamentoMensal: 120000 });
    expect(r?.status).toBe(200);
    expect(state.logs[0].detalhes).toMatchObject({ campos: ["meta_orcamento_mensal", "telefone_contato"], antes: { telefone_contato: "(61) 0000-0000", meta_orcamento_mensal: 100000 }, depois: { telefone_contato: "(61) 9999-9999", meta_orcamento_mensal: 120000 } });
  });

  it("sem alteração real, não grava nem audita", async () => {
    const r = await patch({ telefoneContato: "(61) 0000-0000" });
    expect(r?.status).toBe(200);
    expect(state.updates).toEqual([]);
    expect(state.logs).toEqual([]);
  });

  it("se a auditoria falhar, nada é salvo", async () => {
    state.falharLog = true;
    const r = await patch({ telefoneContato: "(61) 9999-9999" });
    expect(r?.status).toBe(503);
    expect(state.updates).toEqual([]);
  });

  it("se a gravação falhar depois da auditoria, registra a falha", async () => {
    state.falharUpdate = true;
    const r = await patch({ telefoneContato: "(61) 9999-9999" });
    expect(r?.status).toBe(400);
    expect(state.logs.map((l) => l.acao)).toEqual(["alterou_configuracoes", "falhou_alterar_configuracoes"]);
  });

  it("sem permissão de configurações, recusa antes de ler ou gravar", async () => {
    state.allowed = false;
    const r = await patch({ pixChave: "x", confirmarAlteracaoPix: true });
    expect(r?.status).toBe(403);
    expect(state.updates).toEqual([]);
    expect(state.logs).toEqual([]);
  });
});
