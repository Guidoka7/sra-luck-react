import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function worker(name: string) {
  return readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
}

const adminAuth = worker("admin-auth.ts");
const staff = worker("staff-api.ts");
const novasVendas = worker("admin-novas-vendas.ts");
const cirurgia = worker("admin-surgery-flow.ts");
const monitoramento = worker("monitoramento-erros.ts");
const notificacoes = worker("admin-notificacoes.ts");
const creditOps = worker("credit-ops.ts");
const rd = worker("rd-station-readonly.ts");
const integrations = worker("integrations-core.ts");
const clientPush = worker("client-push.ts");
const pushSender = worker("web-push-sender.ts");
const credenciais = worker("integrations-credenciais.ts");

describe("regressões de segurança RBAC e borda HTTP", () => {
  it("centraliza as permissões sensíveis novas", () => {
    for (const key of [
      "EQUIPE_GERENCIAR",
      "CREDITO_GERENCIAR",
      "NOTIFICACOES_GERENCIAR",
      "MONITORAMENTO_VISUALIZAR",
      "RELATORIOS_VISUALIZAR",
      "INTEGRACOES_OPERAR_FINANCEIRO",
    ]) expect(adminAuth).toContain(key);
  });

  it("gestão de equipe exige RBAC e bloqueia escalada de privilégio", () => {
    expect(staff).toContain("PERMISSOES_ADMIN.EQUIPE_GERENCIAR");
    expect(staff).toContain("Somente o perfil administrativo pode criar acessos elevados.");
    expect(staff).toContain("Somente o perfil administrativo pode alterar cargo ou permissões.");
    expect(staff).toContain("MAX_TENTATIVAS_LOGIN_EQUIPE_IP");
    expect(staff).toContain("MAX_TENTATIVAS_LOGIN_EQUIPE_EMAIL");
  });

  it("staging do CRM não pode alterar cliente sem clientes.editar", () => {
    expect(novasVendas).toContain("PERMISSOES_ADMIN.CLIENTES_EDITAR");
    expect(novasVendas).toContain("Requisição de origem não autorizada.");
  });

  it("fluxo cirúrgico legado não grava quitação nem agenda pela regra antiga (SL-09)", () => {
    // /ciclo (que exigia FINANCEIRO_BAIXA_MANUAL) e /previsao respondem 410 desde 06/11/2026.
    expect(cirurgia).toContain("PERMISSOES_ADMIN.AGENDA_GERENCIAR");
    expect(cirurgia).toContain("rotaLegadaDesativada(");
    expect(cirurgia).not.toContain('rpc("agendar_cirurgia_data"');
    expect(cirurgia).not.toContain("updates.status_financeiro");
    expect(cirurgia).not.toContain('usuario: "admin_worker"');
  });

  it("telemetria pública é limitada e monitoramento administrativo é restrito", () => {
    expect(monitoramento).toContain("PERMISSOES_ADMIN.MONITORAMENTO_VISUALIZAR");
    expect(monitoramento).toContain('rpc("rate_limit_consumir"');
    expect(monitoramento).toContain("p_max_tentativas: 60");
  });

  it("notificações e credit ops exigem permissões granulares", () => {
    expect(notificacoes).toContain("PERMISSOES_ADMIN.NOTIFICACOES_GERENCIAR");
    expect(notificacoes).toContain("PERMISSOES_ADMIN.FINANCEIRO_VALIDAR_COMPROVANTE");
    expect(creditOps).toContain("PERMISSOES_ADMIN.CREDITO_GERENCIAR");
    expect(creditOps).toContain("PERMISSOES_ADMIN.EQUIPE_GERENCIAR");
  });

  it("segredos de webhook não são aceitos pela URL e MP normaliza data.id", () => {
    expect(rd).not.toContain('searchParams.get("key")');
    expect(rd).toContain('request.headers.get("x-sra-luck-rd-key")');
    expect(integrations).toContain(').toLowerCase();');
    expect(integrations).toContain('contentLength > 512_000');
  });

  it("OAuth RD revalida o colaborador e não devolve detalhe interno", () => {
    expect(rd).toContain("buscarColaboradorAdminAtivo(adminId, env)");
    expect(rd).toContain("INTEGRACOES_GERENCIAR_CREDENCIAIS");
    expect(rd).not.toContain('detalhe: error instanceof Error ? error.message');
  });

  it("Web Push não aceita endpoint arbitrário e o emissor repete a validação", () => {
    expect(clientPush).toContain("endpointPushPermitido");
    expect(clientPush).toContain('host === "fcm.googleapis.com"');
    expect(clientPush).toContain('host === "web.push.apple.com"');
    expect(pushSender).toContain("endpointPushPermitido");
    expect(pushSender).toContain("Assinatura push inválida removida.");
  });

  it("credenciais de integração usam separação de domínio criptográfico", () => {
    expect(credenciais).toContain("sra-luck:integrations-credentials:v2:");
    expect(credenciais).toContain("derivarChaveLegada");
    expect(credenciais).toContain("Compatibilidade somente de leitura");
  });
});

// Exercise the permission resolver itself; handler integration is covered by security-runtime.
import { adminReadPermissions, canReadAdminRoute } from "./admin-route-permissions";
import { PERMISSOES_ADMIN as P, type ColaboradorAdmin } from "./admin-auth";

describe("matriz executável de permissões de leitura", () => {
  it.each([
    ["/api/admin/financeiro/recebiveis", P.FINANCEIRO_REVISAO],
    ["/api/admin/clientes/c/boletos", P.FINANCEIRO_VALIDAR_COMPROVANTE],
    ["/api/admin/staff", P.EQUIPE_GERENCIAR],
    ["/api/admin/credit-ops/contracts", P.CREDITO_GERENCIAR],
    ["/api/admin/previsao-liberacoes", P.AGENDA_GERENCIAR],
    ["/api/admin/integrations/credenciais", P.INTEGRACOES_GERENCIAR_CREDENCIAIS],
    ["/api/admin/relatorios/historico", P.RELATORIOS_VISUALIZAR],
    ["/api/admin/monitoramento-erros", P.MONITORAMENTO_VISUALIZAR],
  ])("nega sem permissão e aceita a permissão de %s", (path, permission) => {
    const actor: ColaboradorAdmin = { id: "test", auth_user_id: "test", cargo: "financeiro", ativo: true, permissoes: [] };
    expect(adminReadPermissions(path)).toContain(permission);
    expect(canReadAdminRoute(actor, path)).toBe(false);
    expect(canReadAdminRoute({ ...actor, permissoes: [permission] }, path)).toBe(true);
    expect(canReadAdminRoute({ ...actor, cargo: "administrativo" }, path)).toBe(true);
  });
});
