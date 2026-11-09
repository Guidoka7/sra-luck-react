import { recusaRotinaAgendada } from "./cron-auth";
import { publicError } from "./http-security";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { buscarColaboradorAdminAtivo, PERMISSOES_ADMIN, temPermissaoAdmin } from "./admin-auth";
import { getCookie, verificarTokenAdmin, verificarTokenSessao } from "./session";
import { CATALOGO_PROVEDORES, credenciaisApi, integracaoDesativada, obterCredencial, obterCredencialParaValidacao, salvarCredencialInterna } from "./integrations-credenciais";
import { garantirWebhooksRd, rdStationReadonlyApi, testarConexaoRdParaAtivacao } from "./rd-station-readonly";
import { validarConfiguracaoVapid, webPushConfigApi } from "./web-push-config";
import { getRequestId, pseudonymizeActorId, requestLogger } from "./logger";
import { carregarContaFCM, validarContaFCM, fingerprintFCM } from "./android-fcm-sender";
import { testarGemini } from "./frase-do-dia";
import { caRequest, contaAzulApi, contaAzulBloqueadaNoAmbiente, depsPadrao, ErroContaAzul, MENSAGEM_PREVIEW_BLOQUEADO, sincronizarContaAzul } from "./conta-azul";
import { contaAzulVinculosApi } from "./conta-azul-vinculos";
import { importacaoAgendadaSeDevida, importarCrm, passadaEmAndamento, ORCAMENTO_RODADA_MS, reprocessarNegociacao } from "./crm-importacao";
import { agendarProcessamentoFila, drenarFilaRd, ORCAMENTO_AGENDADO_MS } from "./rd-webhook-fila";
import { avancarOrigemGeral } from "./crm-origem-geral";
import { carregarContatosDoEspelho } from "./crm-espelho";
import { avancarContagens } from "./crm-contagens";
import { atualizarCatalogoSeVencido } from "./crm-catalogo";
import { pendenciasApi } from "./integracao-pendencias";
import { catalogo, configDaFuncao, ESQUEMAS_CONFIG, salvarConfig, type ConfigCrm } from "./integracoes-registro";
import { calcularEncargosAtraso } from "../src/lib/financeiro/encargos";
import { MENSAGEM_BLOQUEIO_PAGAMENTO, motivoBloqueioPagamento } from "../src/lib/financeiro/parcelaPagavel";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function timingSafeEqual(a: string, b: string) {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function requireAdmin(request: Request, env: Env) {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  const session = await verificarTokenAdmin(getCookie(request, "admin_session"), env.CLIENTE_SESSION_SECRET);
  return session?.adminId ?? null;
}

async function requireAdminPermission(request: Request, env: Env, permission: string): Promise<{ adminId: string; colaboradorId: string } | Response> {
  const adminId = await requireAdmin(request, env);
  if (!adminId) return json({ erro: "Sessão administrativa expirada." }, 401);
  try {
    const colaborador = await buscarColaboradorAdminAtivo(adminId, env);
    if (!colaborador || !temPermissaoAdmin(colaborador, permission)) {
      return json({ erro: "Seu papel não tem permissão para executar esta operação." }, 403);
    }
    return { adminId, colaboradorId: colaborador.id };
  } catch {
    return json({ erro: "Não foi possível validar sua permissão agora." }, 503);
  }
}

async function requireClient(request: Request, env: Env) {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  const session = await verificarTokenSessao(getCookie(request, "cliente_session"), env.CLIENTE_SESSION_SECRET);
  return session?.clienteId ?? null;
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try { return origin === new URL(request.url).origin; } catch { return false; }
}

async function createMercadoPagoPreference(request: Request, env: Env) {
  const client = await requireClient(request, env);
  if (!client) return json({ erro: "Sessão expirada." }, 401);
  if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
  const log = requestLogger(request).child({ actorType: "cliente", actorId: await pseudonymizeActorId(client, env), action: "payment.mercado_pago.preference.create", provider: "mercado_pago" });
  const accessToken = await obterCredencial(env, "mercado_pago", "access_token");
  if (!accessToken) {
    log.warn("Mercado Pago não configurado", { eventCode: "MP_NOT_CONFIGURED", statusCode: 503 });
    return json({ erro: "Mercado Pago não configurado." }, 503);
  }
  const body = await request.json().catch(() => ({})) as { boletoId?: string };
  const boletoId = String(body.boletoId || "");
  if (!boletoId) return json({ erro: "Parcela não informada." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data: boleto, error } = await db.from("boletos")
    .select("id,cliente_id,numero_parcela,total_parcelas,valor,status,data_vencimento,suspensa,arquivada,clientes(financeiro_taxa_cartao)")
    .eq("id", boletoId).eq("cliente_id", client).maybeSingle();
  if (error) {
    log.error("Falha ao consultar parcela para checkout", { entityType: "boleto", entityId: boletoId, eventCode: "MP_BOLETO_LOOKUP_FAILED", statusCode: 500, error });
    return json({ erro: "Não foi possível validar a parcela." }, 500);
  }
  if (!boleto) return json({ erro: "Parcela não encontrada." }, 404);
  // Só `nao_pago` e `rejeitado` aceitam novo pagamento. Em especial, a parcela
  // `pendente_confirmacao` já tem comprovante (ou pagamento aprovado) em conferência:
  // um novo checkout cobraria a cliente duas vezes.
  const bloqueio = motivoBloqueioPagamento(boleto);
  if (bloqueio) {
    log.warn("Checkout recusado: parcela não aceita pagamento agora", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_PREFERENCE_BLOCKED", statusCode: 409, motivo: bloqueio });
    return json({ erro: MENSAGEM_BLOQUEIO_PAGAMENTO[bloqueio], codigo: "PARCELA_NAO_PAGAVEL", motivo: bloqueio }, 409);
  }

  const valorNominal = Number(boleto.valor);
  const { encargos } = calcularEncargosAtraso(valorNominal, boleto.data_vencimento);
  const cliente = Array.isArray(boleto.clientes) ? boleto.clientes[0] : boleto.clientes;
  const taxaCartao = Number(cliente?.financeiro_taxa_cartao ?? 5.4);
  const valorComTaxa = Math.round((valorNominal + encargos) * (1 + taxaCartao / 100) * 100) / 100;

  const base = (env.PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  const preference = {
    items: [{ id: boleto.id, title: `Sra. Luck — Parcela ${boleto.numero_parcela}/${boleto.total_parcelas || ""}`, quantity: 1, currency_id: "BRL", unit_price: valorComTaxa }],
    external_reference: `boleto:${boleto.id}`,
    back_urls: { success: `${base}/agenda?pagamento=sucesso`, pending: `${base}/agenda?pagamento=pendente`, failure: `${base}/agenda?pagamento=falha` },
    auto_return: "approved",
    notification_url: `${base}/api/integrations/mercado-pago/webhook`,
    statement_descriptor: "SRA LUCK",
    metadata: { boleto_id: boleto.id, cliente_id: client },
  };

  const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(preference),
  });
  const mp = await response.json().catch(() => ({})) as any;
  if (!response.ok || !mp?.id || !mp?.init_point) {
    log.error("Falha ao criar preferência Mercado Pago", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_PREFERENCE_FAILED", statusCode: 502, providerStatus: response.status });
    return json({ erro: "Não foi possível abrir o pagamento por cartão." }, 502);
  }
  log.info("Preferência Mercado Pago criada", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_PREFERENCE_CREATED" });
  return json({ preferenceId: mp.id, checkoutUrl: mp.init_point });
}

async function validateMercadoPagoSignature(request: Request, webhookSecret: string | null) {
  if (!webhookSecret) return false;
  const signature = request.headers.get("x-signature") || "";
  const requestId = request.headers.get("x-request-id") || "";
  const dataId = (new URL(request.url).searchParams.get("data.id") || new URL(request.url).searchParams.get("data_id") || "").toLowerCase();
  const parts = Object.fromEntries(signature.split(",").map((item) => item.trim().split("=")).filter(([k, v]) => k && v));
  const ts = parts.ts || "", v1 = parts.v1 || "";
  if (!dataId || !ts || !v1) return false;
  let manifest = "";
  if (dataId) manifest += `id:${dataId};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;
  const computed = await hmacHex(webhookSecret, manifest);
  return timingSafeEqual(computed, v1);
}

async function handleMercadoPagoWebhook(request: Request, env: Env) {
  const log = requestLogger(request).child({ actorType: "system", action: "payment.mercado_pago.webhook", provider: "mercado_pago" });
  const accessToken = await obterCredencial(env, "mercado_pago", "access_token");
  const webhookSecret = await obterCredencial(env, "mercado_pago", "webhook_secret");
  if (!accessToken || !webhookSecret) return json({ erro: "Mercado Pago não configurado." }, 503);
  if (!(await validateMercadoPagoSignature(request, webhookSecret))) {
    log.warn("Webhook Mercado Pago com assinatura inválida", { eventCode: "MP_WEBHOOK_INVALID_SIGNATURE", statusCode: 401 });
    return json({ erro: "Assinatura inválida." }, 401);
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 512_000) return json({ erro: "Evento muito grande." }, 413);
  const paymentId = String(new URL(request.url).searchParams.get("data.id") || new URL(request.url).searchParams.get("data_id") || "");
  if (!paymentId) return json({ ok: true, ignored: true }, 200);
  const db = createServiceSupabaseClient(env);

  const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const payment = await response.json().catch(() => ({})) as any;
  if (!response.ok) {
    log.error("Falha ao consultar pagamento Mercado Pago", { eventCode: "MP_PAYMENT_LOOKUP_FAILED", statusCode: 502, providerStatus: response.status, externalPaymentId: paymentId });
    return json({ erro: "Falha ao confirmar pagamento no provedor." }, 502);
  }
  const externalReference = String(payment?.external_reference || "");
  const boletoId = externalReference.startsWith("boleto:") ? externalReference.slice(7) : String(payment?.metadata?.boleto_id || "");
  if (!boletoId) return json({ ok: true, ignored: true }, 200);

  const { data: boleto } = await db.from("boletos").select("id,cliente_id,valor,status,observacoes").eq("id", boletoId).maybeSingle();
  if (!boleto) return json({ ok: true, ignored: true }, 200);

  const statusProvedor = String(payment.status || "unknown");
  const valorPago = Number(payment.transaction_amount || 0);
  const pagoEm = payment.date_approved ? String(payment.date_approved) : null;
  const { data: existente } = await db.from("pagamentos_externos").select("id,status_validacao").eq("provedor", "mercado_pago").eq("external_payment_id", paymentId).maybeSingle();

  const dadosProvedor = { boleto_id: boleto.id, cliente_id: boleto.cliente_id, external_reference: externalReference || null, valor: Number.isFinite(valorPago) ? valorPago : null, status_provedor: statusProvedor, metodo: String(payment.payment_method_id || payment.payment_type_id || "cartao"), pago_em: pagoEm, payload: { id: paymentId, status: statusProvedor, transaction_amount: valorPago, date_approved: pagoEm } };
  if (existente) {
    const { error } = await db.from("pagamentos_externos").update(dadosProvedor).eq("id", existente.id);
    if (error) {
      log.error("Falha ao atualizar evento externo de pagamento", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_EXTERNAL_EVENT_UPDATE_FAILED", statusCode: 500, error });
      return json({ erro: "Não foi possível atualizar o evento externo." }, 500);
    }
  } else {
    const { error } = await db.from("pagamentos_externos").insert({ provedor: "mercado_pago", external_payment_id: paymentId, status_validacao: "aguardando_validacao", ...dadosProvedor });
    if (error) {
      log.error("Falha ao registrar evento externo de pagamento", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_EXTERNAL_EVENT_INSERT_FAILED", statusCode: 500, error });
      return json({ erro: "Não foi possível registrar o evento externo." }, 500);
    }
  }

  if (statusProvedor === "approved" && boleto.status !== "pago") {
    const marcador = `[Mercado Pago ${paymentId}]`;
    const atual = String(boleto.observacoes || "");
    const observacoes = atual.includes(marcador) ? atual : [atual, `${marcador} Pagamento aprovado pelo provedor; aguardando conferência humana.`].filter(Boolean).join("\n");
    const { error } = await db.from("boletos").update({ status: "pendente_confirmacao", observacoes }).eq("id", boleto.id).neq("status", "pago");
    if (error) log.error("Pagamento aprovado, mas parcela não entrou na fila humana", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_PENDING_CONFIRMATION_FAILED", error });
  }

  const { error: integrationEventError } = await db.from("integracao_eventos").upsert({ provedor: "mercado_pago", event_id: paymentId, event_type: "payment_status", referencia: boleto.id, payload: dadosProvedor, status: "processado", processado_em: new Date().toISOString() }, { onConflict: "provedor,event_id", ignoreDuplicates: false });
  if (integrationEventError) log.warn("Webhook processado, mas evento de integração não foi persistido", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_INTEGRATION_EVENT_FAILED", error: integrationEventError });

  const { error: auditError } = await db.from("logs_alteracoes").insert({ usuario: "sistema:mercado_pago", acao: "recebeu_evento_mercado_pago", entidade: "boletos", entidade_id: boleto.id, detalhes: { paymentId, statusProvedor, transactionAmount: payment.transaction_amount ?? null, cliente_id: boleto.cliente_id, baixaAutomatica: false, aguardandoConferenciaHumana: statusProvedor === "approved" } });
  if (auditError) log.warn("Webhook processado, mas auditoria de negócio não foi persistida", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_AUDIT_LOG_FAILED", error: auditError });

  log.info("Webhook Mercado Pago processado", { entityType: "boleto", entityId: boleto.id, eventCode: "MP_WEBHOOK_PROCESSED", providerPaymentStatus: statusProvedor, awaitingHumanReview: statusProvedor === "approved" });
  return json({ ok: true, statusProvedor, aguardandoConferencia: statusProvedor === "approved", baixaAutomatica: false }, 200);
}

type ResultadoTesteIntegracao = {
  conectado: boolean;
  detalhe: string;
  latenciaMs: number;
  codigo?: string;
  tipoValidacao: "api_real" | "criptografica";
};

async function credenciaisObrigatoriasAusentes(env: Env, provedor: string) {
  const config = CATALOGO_PROVEDORES[provedor];
  if (!config) return ["Provedor desconhecido"];
  const ausentes: string[] = [];
  for (const campo of config.campos.filter((c) => c.obrigatorio)) {
    const valor = await obterCredencialParaValidacao(env, provedor, campo.chave);
    if (!valor?.trim()) ausentes.push(campo.label);
  }
  return ausentes;
}

async function testarProvedorReal(env: Env, provedor: string, ator: string): Promise<ResultadoTesteIntegracao> {
  const inicio = Date.now();
  const finalizar = (parcial: Omit<ResultadoTesteIntegracao, "latenciaMs">): ResultadoTesteIntegracao => ({ ...parcial, latenciaMs: Date.now() - inicio });
  const ausentes = await credenciaisObrigatoriasAusentes(env, provedor);
  if (ausentes.length && provedor !== "web_push") return finalizar({
    conectado: false,
    detalhe: `Credenciais obrigatórias ausentes: ${ausentes.join(", ")}.`,
    codigo: "CREDENCIAL_AUSENTE",
    tipoValidacao: "api_real",
  });

  if (provedor === "mercado_pago") {
    const accessToken = await obterCredencialParaValidacao(env, "mercado_pago", "access_token");
    if (!accessToken) return finalizar({ conectado: false, detalhe: "Access Token não configurado.", codigo: "CREDENCIAL_AUSENTE", tipoValidacao: "api_real" });
    try {
      const response = await fetch("https://api.mercadopago.com/v1/payment_methods", { headers: { Authorization: `Bearer ${accessToken}` } });
      if (response.ok) return finalizar({ conectado: true, detalhe: "Mercado Pago autenticou o Access Token e respondeu à API real.", tipoValidacao: "api_real" });
      return finalizar({ conectado: false, detalhe: `Mercado Pago rejeitou a credencial (HTTP ${response.status}).`, codigo: response.status === 401 || response.status === 403 ? "AUTENTICACAO_RECUSADA" : "PROVEDOR_RECUSOU", tipoValidacao: "api_real" });
    } catch {
      return finalizar({ conectado: false, detalhe: "Falha de rede ao contatar o Mercado Pago.", codigo: "PROVEDOR_INDISPONIVEL", tipoValidacao: "api_real" });
    }
  }

  if (provedor === "gemini") {
    const apiKey = await obterCredencialParaValidacao(env, "gemini", "api_key");
    const modelo = await obterCredencialParaValidacao(env, "gemini", "modelo");
    if (!apiKey) return finalizar({ conectado: false, detalhe: "API Key do Gemini não configurada.", codigo: "CREDENCIAL_AUSENTE", tipoValidacao: "api_real" });
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, { headers: { Accept: "application/json" } });
      const data = await response.json().catch(() => ({})) as any;
      if (!response.ok) return finalizar({ conectado: false, detalhe: `Google Gemini rejeitou a chave (HTTP ${response.status}).`, codigo: response.status === 400 || response.status === 401 || response.status === 403 ? "AUTENTICACAO_RECUSADA" : "PROVEDOR_RECUSOU", tipoValidacao: "api_real" });
      const nomes = Array.isArray(data?.models) ? data.models.map((m: any) => String(m?.name || "").replace(/^models\//, "")) : [];
      if (modelo && nomes.length && !nomes.includes(modelo.replace(/^models\//, ""))) {
        return finalizar({ conectado: false, detalhe: `A chave é válida, mas o modelo configurado "${modelo}" não está disponível para ela.`, codigo: "CONFIGURACAO_INVALIDA", tipoValidacao: "api_real" });
      }
      return finalizar({ conectado: true, detalhe: modelo ? `Gemini autenticado; modelo "${modelo}" disponível.` : "Gemini autenticado; a API listou os modelos disponíveis.", tipoValidacao: "api_real" });
    } catch {
      return finalizar({ conectado: false, detalhe: "Falha de rede ao contatar o Gemini.", codigo: "PROVEDOR_INDISPONIVEL", tipoValidacao: "api_real" });
    }
  }

  if (provedor === "web_push") {
    const [subject, publicKey, privateKey] = await Promise.all([
      obterCredencialParaValidacao(env, "web_push", "vapid_subject"),
      obterCredencialParaValidacao(env, "web_push", "vapid_public_key"),
      obterCredencialParaValidacao(env, "web_push", "vapid_private_key"),
    ]);
    const v = subject && publicKey && privateKey ? await validarConfiguracaoVapid({ subject, publicKey, privateKey }) : {valido:false,detalhe:"VAPID não configurado."};
    const fcm=await carregarContaFCM(env,true);
    if(fcm)try{
      await validarContaFCM(fcm);
      const audit=await createServiceSupabaseClient(env).from("logs_alteracoes").insert({usuario:ator,acao:"validou_firebase_push",entidade:"integracoes",entidade_id:"web_push",detalhes:{validado:true,projeto:fcm.project_id,fingerprint:await fingerprintFCM(fcm),enviouMensagem:false}});
      if(audit.error)return finalizar({conectado:false,detalhe:"Não foi possível registrar a validação FCM.",codigo:"AUDITORIA_INDISPONIVEL",tipoValidacao:"api_real"});
      return finalizar({conectado:true,detalhe:v.valido?"Web Push e Firebase autenticados para os mesmos templates e automações.":"Firebase autenticado. O canal Web Push ainda precisa de VAPID válido.",tipoValidacao:"api_real"});
    }catch {
      await createServiceSupabaseClient(env).from("logs_alteracoes").insert({usuario:ator,acao:"validou_firebase_push",entidade:"integracoes",entidade_id:"web_push",detalhes:{validado:false,projeto:fcm.project_id,fingerprint:await fingerprintFCM(fcm),enviouMensagem:false}});
      if(!v.valido)return finalizar({conectado:false,detalhe:"Firebase sem autenticação e VAPID indisponível.",codigo:"CONFIGURACAO_INVALIDA",tipoValidacao:"api_real"}); }

    return finalizar(v.valido
      ? { conectado: true, detalhe: "Par VAPID validado criptograficamente: pública e privada pertencem ao mesmo par P-256.", tipoValidacao: "criptografica" }
      : { conectado: false, detalhe: v.detalhe, codigo: "CONFIGURACAO_INVALIDA", tipoValidacao: "criptografica" });
  }

  if (provedor === "rd_station") {
    try {
      await testarConexaoRdParaAtivacao(env);
      return finalizar({ conectado: true, detalhe: "RD Station autenticado na API CRM v2 (somente leitura). O Access Token foi renovado se necessário.", tipoValidacao: "api_real" });
    } catch (error) {
      const codigo = error instanceof Error ? error.message : "";
      const precisaReconectar = /^(RD_ACCESS_TOKEN_MISSING|RD_REFRESH_TOKEN_MISSING|RD_OAUTH_CLIENT_NOT_CONFIGURED|RD_OAUTH_HTTP_40[013]|RD_HTTP_40[13])$/.test(codigo);
      return finalizar({
        conectado: false,
        detalhe: precisaReconectar
          ? "O RD Station não autorizou a conexão, mesmo após tentar a renovação do token. Reconecte a integração via OAuth."
          : "Não foi possível validar o RD Station agora. Verifique a conectividade e tente novamente.",
        codigo: precisaReconectar ? "AUTENTICACAO_RECUSADA" : "PROVEDOR_INDISPONIVEL",
        tipoValidacao: "api_real",
      });
    }
  }

  if (provedor === "conta_azul") {
    const credenciais = {
      obter: (chave: string) => obterCredencialParaValidacao(env, "conta_azul", chave),
      salvar: (chave: string, valor: string, ator: string) => salvarCredencialInterna(env, "conta_azul", chave, valor, ator),
    };
    try {
      const r = await caRequest(depsPadrao(env, { credenciais }), "GET", "/v1/pessoas/conta-conectada") as Record<string, unknown>;
      return finalizar({ conectado: true, detalhe: `Conta Azul autenticada na empresa ${String(r?.nome_fantasia || r?.razao_social || "conectada")}.`, tipoValidacao: "api_real" });
    } catch (error) {
      const detalhe = error instanceof ErroContaAzul ? error.message : "Falha ao contatar a Conta Azul.";
      const codigo = error instanceof ErroContaAzul && [401, 403].includes(error.status) ? "AUTENTICACAO_RECUSADA" : error instanceof ErroContaAzul && error.retentavel ? "PROVEDOR_INDISPONIVEL" : "CONFIGURACAO_INVALIDA";
      return finalizar({ conectado: false, detalhe, codigo, tipoValidacao: "api_real" });
    }
  }

  return finalizar({ conectado: false, detalhe: "Este adaptador ainda não possui validação real implementada; por segurança, não pode ser ativado.", codigo: "VALIDACAO_REAL_INDISPONIVEL", tipoValidacao: "api_real" });
}

async function registrarTesteIntegracao(env: Env, usuario: string, provedor: string, resultado: ResultadoTesteIntegracao) {
  const db = createServiceSupabaseClient(env);
  await db.from("logs_alteracoes").insert({
    usuario,
    acao: "testou_conexao_integracao",
    entidade: "integracoes",
    entidade_id: provedor,
    detalhes: resultado,
  });
}

async function testarConexao(request: Request, env: Env) {
  const authorization = await requireAdminPermission(request, env, PERMISSOES_ADMIN.INTEGRACOES_GERENCIAR_CREDENCIAIS);
  if (authorization instanceof Response) return authorization;
  if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
  const body = await request.json().catch(() => ({})) as { provedor?: string };
  const provedor = String(body.provedor || "");
  const resultado = await testarProvedorReal(env, provedor, authorization.colaboradorId);
  await registrarTesteIntegracao(env, authorization.colaboradorId, provedor, resultado);
  requestLogger(request).info("Teste real de integração concluído", { eventCode: "INTEGRATION_REAL_TEST_COMPLETED", provider: provedor, connected: resultado.conectado, latencyMs: resultado.latenciaMs, code: resultado.codigo });
  return json(resultado, resultado.conectado ? 200 : 422);
}

async function alterarEstadoIntegracao(request: Request, env: Env) {
  const authorization = await requireAdminPermission(request, env, PERMISSOES_ADMIN.INTEGRACOES_GERENCIAR_CREDENCIAIS);
  if (authorization instanceof Response) return authorization;
  if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
  const body = await request.json().catch(() => ({})) as { provedor?: string; ativo?: boolean };
  const provedor = String(body.provedor || "");
  if (typeof body.ativo !== "boolean" || !provedor) return json({ erro: "Informe provedor e estado ativo." }, 400);

  const db = createServiceSupabaseClient(env);
  if (!body.ativo) {
    const { error } = await db.from("integracoes_estado").upsert({ provedor, ativo: false, atualizado_por: authorization.colaboradorId, atualizado_em: new Date().toISOString() }, { onConflict: "provedor" });
    if (error) return json({ erro: "Não foi possível desativar a integração." }, 409);
    await db.from("logs_alteracoes").insert({ usuario: authorization.colaboradorId, acao: "desativou_integracao", entidade: "integracoes", entidade_id: provedor, detalhes: { validacaoReal: true } });
    return json({ ok: true, provedor, ativo: false });
  }

  const resultado = await testarProvedorReal(env, provedor, authorization.colaboradorId);
  await registrarTesteIntegracao(env, authorization.colaboradorId, provedor, resultado);
  if (!resultado.conectado) {
    await db.from("integracoes_estado").upsert({ provedor, ativo: false, atualizado_por: authorization.colaboradorId, atualizado_em: new Date().toISOString() }, { onConflict: "provedor" });
    await db.from("logs_alteracoes").insert({ usuario: authorization.colaboradorId, acao: "falhou_ativacao_integracao", entidade: "integracoes", entidade_id: provedor, detalhes: resultado });
    return json({ erro: resultado.detalhe, codigo: resultado.codigo || "VALIDACAO_FALHOU", resultado, ativo: false }, 422);
  }

  const { error } = await db.from("integracoes_estado").upsert({ provedor, ativo: true, atualizado_por: authorization.colaboradorId, atualizado_em: new Date().toISOString() }, { onConflict: "provedor" });
  if (error) return json({ erro: "A validação passou, mas não foi possível persistir a ativação." }, 409);
  await db.from("logs_alteracoes").insert({ usuario: authorization.colaboradorId, acao: "ativou_integracao_validada", entidade: "integracoes", entidade_id: provedor, detalhes: resultado });
  return json({ ok: true, provedor, ativo: true, resultado });
}

/**
 * Agendador (pg_cron 1x/dia desde a migration_126, ou Vercel Cron): importação do CRM na frequência
 * configurada e sincronização da Conta Azul, cada uma só se estiver ligada.
 */
type BackgroundContext = { waitUntil?: (p: Promise<unknown>) => void };

export { cronAutorizadoPeloBanco } from "./cron-auth";

async function cronIntegracoes(request: Request, env: Env, ctx?: BackgroundContext) {
  const recusa = await recusaRotinaAgendada(request, env);
  if (recusa) return recusa;
  const resultado: Record<string, unknown> = {};

  try { resultado.rdWebhooks = await garantirWebhooksRd(env, "sistema:agendador"); }
  catch { resultado.rdWebhooks = { erro: "Falha ao garantir webhooks do RD Station." }; }

  const crm = importacaoAgendadaSeDevida(env, { orcamentoMs: ORCAMENTO_IMPORTACAO_MS });
  if (ctx?.waitUntil) {
    ctx.waitUntil(crm.then(() => undefined).catch(() => undefined));
    resultado.crm = { agendada: true, processamento: "segundo_plano" };
  } else {
    try { resultado.crm = await crm; } catch { resultado.crm = { erro: "Falha na importação agendada do CRM." }; }
  }

  // Catálogo de funis/campos do RD: renova quando vence (6 h) para a tela abrir sem esperar o RD.
  // Com a importação desligada, não relê o RD.
  const catalogo = (await importacaoCrmLigada(env)) ? atualizarCatalogoSeVencido(env) : Promise.resolve({ executada: false, motivo: "importacao_desligada" });
  if (ctx?.waitUntil) {
    ctx.waitUntil(catalogo.then(() => undefined).catch(() => undefined));
    resultado.rdCatalogo = { agendado: true, processamento: "segundo_plano" };
  } else {
    try { resultado.rdCatalogo = await catalogo; } catch { resultado.rdCatalogo = { erro: "Falha ao atualizar o catálogo do RD Station." }; }
  }

  try { resultado.contaAzul = await sincronizarContaAzul(env, { origem: "agendada", ator: "sistema:agendador" }); } catch { resultado.contaAzul = { erro: "Falha na sincronização da Conta Azul." }; }
  return json(resultado);
}

/**
 * Rodada curta (pg_cron a cada 15 min, migration_118/126): o banco só chama quando há trabalho
 * (integracoes_crm_ha_trabalho) e a App confere de novo se a importação está ligada.
 */
/** Margem abaixo dos 300 s da hospedagem para a rodada terminar e gravar a posição. */
/**
 * Tempo máximo de cada rodada de 5 min. Era 260 s (quase a rodada inteira ocupando uma função)
 * e, com todos os funis, o uso do plano da hospedagem estourou e o projeto foi pausado (30/09/2026).
 * Rodadas curtas: a importação anda um pouco mais devagar, mas cabe no limite.
 */
const LIMITE_EXECUCAO_MS = 110_000;
const ORCAMENTO_IMPORTACAO_MS = ORCAMENTO_RODADA_MS;

/** Importação do RD desligada no Console: nenhuma rotina do CRM lê o RD nem regrava o espelho. */
async function importacaoCrmLigada(env: Env) {
  try {
    const config = await configDaFuncao<ConfigCrm>(env, "rd_station", "importacao");
    return Boolean(config.ativo);
  } catch {
    return false;
  }
}

async function cronContinuacaoCrm(request: Request, env: Env, ctx?: BackgroundContext) {
  const recusa = await recusaRotinaAgendada(request, env);
  if (recusa) return recusa;
  // Antes, a varredura do espelho recomeçava sozinha a cada 6 h mesmo com a importação desligada
  // (25 mil negociações + 36 mil contatos relidos e regravados): o Supabase estourou a cota (07/10/2026).
  if (!(await importacaoCrmLigada(env))) return json({ crm: { executada: false, motivo: "importacao_desligada" } });
  // A fila de contatos do espelho pode levar dias para completar. Se existe
  // passada de funis pendente, ela tem prioridade: não bloquear páginas do RD
  // por uma carga global de contatos. A importação lê contatos faltantes sob demanda
  // com cache e limite de tempo; tudo continua a partir do cursor persistido.
  const db=createServiceSupabaseClient(env);
  const configCrm = await configDaFuncao<ConfigCrm>(env, "rd_station", "importacao", { db });
  // Busca de faltantes nunca inicia a carga global de contatos/contagens/origens.
  // Pode começar uma seleção nova mesmo com a passada anterior concluída.
  if(configCrm.status === "data_fechamento" || await passadaEmAndamento(db)){
    // O acionamento dedicado e autenticado de faltantes deve executar agora.
    // Frequência diária continua aplicada na rotina geral; trava e quotas permanecem.
    const rodada = configCrm.status === "data_fechamento"
      ? importarCrm(env, { origem: "agendada", ator: "sistema:agendador" }, { db, config: configCrm, orcamentoMs: ORCAMENTO_IMPORTACAO_MS })
          .then((resultado) => ({ executada: true, resultado }))
      : importacaoAgendadaSeDevida(env, { db, somenteContinuacao: true, orcamentoMs: ORCAMENTO_IMPORTACAO_MS });
    if(typeof ctx?.waitUntil==="function"){
      ctx.waitUntil(rodada.then(()=>undefined).catch(()=>undefined));
      return json({crm:{agendada:true,processamento:"segundo_plano",
        etapa:"continuacao_dos_funis",passadaCompleta:false}},202);
    }
    try{return json({crm:await rodada,etapa:"continuacao_dos_funis"});}
    catch{return json({crm:{erro:"Falha na continuação prioritária da importação."}},503);}
  }
  // Carga única dos contatos; depois a importação; no tempo que sobra (a hospedagem encerra em 300 s),
  // a contagem dos funis e a origem. Uma depois da outra: nunca disputam o limite de 120 consultas/min do RD.
  const inicio = Date.now();
  // Antes de tudo, a carga única dos contatos do RD no espelho (100 por consulta): enquanto ela não
  // termina, a importação gastaria uma consulta por cliente nova. Termina em poucas rodadas e não volta.
  const log = requestLogger(request).child({ actorType: "system", provider: "rd_station", action: "crm.continuacao" });
  const tarefa = carregarContatosDoEspelho(env, { orcamentoMs: ORCAMENTO_IMPORTACAO_MS }).catch(() => {
    // Não inventar "concluída" após erro. Continuar importação/contagens
    // quando possível, mas registrar incidente com código fixo sem dados de clientes.
    log.error("Falha na carga inicial de contatos do RD", { eventCode: "RD_CONTATOS_ESPELHO_CARGA_FALHOU", statusCode: 503 });
    return { executada: false, concluida: false, lidos: 0, motivo: "falha_na_carga" };
  }).then(async (carga) => {
    if (carga.executada && !carga.concluida) return { carga };
    return importacaoAgendadaSeDevida(env, { somenteContinuacao: true, orcamentoMs: ORCAMENTO_IMPORTACAO_MS }).then(async (crm) => {
      let restante = LIMITE_EXECUCAO_MS - (Date.now() - inicio);
      const contagens = restante < 20_000
        ? { executada: false, motivo: "sem_tempo_nesta_rodada" }
        : await avancarContagens(env, { orcamentoMs: Math.min(40_000, restante) }).catch(() => {
          log.error("Falha na varredura de contagens do RD", { eventCode: "RD_CONTAGENS_VARREDURA_FALHOU", statusCode: 503 });
          return { executada: false, motivo: "falha" };
        });
      // Por último, no tempo que sobra: fonte e campanha de todas as negociações (espelho do RD) e das vendas.
      restante = LIMITE_EXECUCAO_MS - (Date.now() - inicio);
      const origem = restante < 30_000
        ? { executada: false, motivo: "sem_tempo_nesta_rodada" }
        : await avancarOrigemGeral(env, { orcamentoMs: Math.min(40_000, restante - 15_000) }).catch(() => ({ executada: false, motivo: "falha" }));
      return { carga, crm, contagens, origem };
    });
  });
  if (ctx?.waitUntil) {
    ctx.waitUntil(tarefa.then(() => undefined).catch(() => undefined));
    return json({ crm: { agendada: true, processamento: "segundo_plano" } });
  }
  try { return json(await tarefa); } catch { return json({ crm: { erro: "Falha na continuação da importação do CRM." } }); }
}

/**
 * Fila do webhook do RD (migration_125/126): chamada pelo gatilho quando um evento entra na fila e
 * 1x/dia pelo pg_cron para as retentativas adiadas, sempre só quando há job devido.
 * Responde na hora e consome a fila em segundo plano com orçamento curto. Sem contexto de segundo
 * plano (servidor local), roda a mesma rodada curta na requisição: limitada pelo orçamento, nunca 300 s.
 */
async function cronFilaWebhooksRd(request: Request, env: Env, ctx?: BackgroundContext) {
  const recusa = await recusaRotinaAgendada(request, env);
  if (recusa) return recusa;
  const opcoes = { orcamentoMs: ORCAMENTO_AGENDADO_MS, origem: "agendada" as const, requestId: getRequestId(request) };
  if (typeof ctx?.waitUntil === "function") {
    const agendada = agendarProcessamentoFila(env, ctx, opcoes);
    return json({ fila: { agendada, processamento: "segundo_plano", ...(agendada ? {} : { motivo: "rodada_em_andamento" }) } }, 202);
  }
  try { return json({ fila: await drenarFilaRd(env, opcoes) }); } catch { return json({ fila: { erro: "Falha ao processar a fila do webhook do RD." } }); }
}

/** Padrão de integrações: registro + configuração por função + uso de hoje (sem segredos). */
async function catalogoApi(request: Request, env: Env) {
  const authorization = await requireAdminPermission(request, env, PERMISSOES_ADMIN.INTEGRACOES_GERENCIAR_CREDENCIAIS);
  if (authorization instanceof Response) return authorization;
  try {
    return json(await catalogo(env));
  } catch {
    return json({ erro: "Não foi possível montar o catálogo de integrações agora." }, 503);
  }
}

/** Grava a configuração (não secreta) de uma função, com versão e auditoria. */
async function salvarConfigApi(request: Request, env: Env) {
  const authorization = await requireAdminPermission(request, env, PERMISSOES_ADMIN.INTEGRACOES_GERENCIAR_CREDENCIAIS);
  if (authorization instanceof Response) return authorization;
  if (!sameOrigin(request)) return json({ erro: "Requisição de origem não autorizada." }, 403);
  const body = await request.json().catch(() => ({})) as { provedor?: unknown; funcao?: unknown; config?: unknown; versao?: unknown };
  if (ESQUEMAS_CONFIG[String(body.provedor)]?.[String(body.funcao)]?.permissao === "financeiro") {
    const financeiro = await requireAdminPermission(request, env, PERMISSOES_ADMIN.INTEGRACOES_OPERAR_FINANCEIRO);
    if (financeiro instanceof Response) return financeiro;
  }
  const r = await salvarConfig(env, body, authorization.colaboradorId);
  if (!r.ok) return json({ erro: r.erro, codigo: r.codigo, ...("versaoAtual" in r ? { versaoAtual: r.versaoAtual } : {}) }, r.status);
  requestLogger(request).info("Configuração de função de integração salva", { eventCode: "INTEGRATION_FUNCTION_CONFIGURED", provider: r.provedor, funcao: r.funcao, versao: r.versao });
  return json(r);
}

const ROTAS_GERAIS_DE_INTEGRACAO = new Set([
  "/api/admin/integrations/credenciais",
  "/api/admin/integrations/config",
  "/api/admin/integrations/testar-conexao",
  "/api/admin/integrations/estado",
]);

/**
 * Conta Azul desligada no ambiente (Production sem autorização): as telas gerais de integração
 * não gravam credencial, configuração nem ativação da Conta Azul. Remover e desativar continuam
 * permitidos, porque só devolvem o ambiente ao estado seguro.
 */
export async function contaAzulTravadaNasRotasGerais(request: Request, env: Env, path: string): Promise<Response | null> {
  if (request.method !== "POST" || !ROTAS_GERAIS_DE_INTEGRACAO.has(path) || !contaAzulBloqueadaNoAmbiente(env)) return null;
  const body = await request.clone().json().catch(() => ({})) as { provedor?: unknown; remover?: unknown; ativo?: unknown; chave?: unknown };
  if (body.provedor !== "conta_azul") return null;
  const voltaAoSeguro = (path.endsWith("/credenciais") && (body.remover === true || (!body.chave && body.ativo === false)))
    || (path.endsWith("/estado") && body.ativo === false);
  if (voltaAoSeguro) return null;
  return json({ erro: MENSAGEM_PREVIEW_BLOQUEADO, codigo: "CONTA_AZUL_AMBIENTE_DESLIGADO" }, 503);
}

export async function integrationsApi(request: Request, env: Env, ctx?: BackgroundContext): Promise<Response | null> {
  // Fila de pendências antes das rotas do RD (que devolvem 404 para caminhos que não conhecem).
  const pendencias = await pendenciasApi(request, env, {
    negociacao: (e, db, id, ator) => reprocessarNegociacao(e, db, id, ator),
    execucao: async (e, ator) => {
      const r = await importarCrm(e, { origem: "manual", ator }, { orcamentoMs: ORCAMENTO_RODADA_MS });
      return r.ok ? { ok: true } : { ok: false, erro: "erro" in r && r.erro ? r.erro : "A execução não foi concluída." };
    },
  });
  if (pendencias) return pendencias;
  const webPush = await webPushConfigApi(request, env);
  if (webPush) return webPush;
  const rd = await rdStationReadonlyApi(request, env, ctx);
  if (rd) return rd;
  const path = new URL(request.url).pathname;
  const travaContaAzul = await contaAzulTravadaNasRotasGerais(request, env, path);
  if (travaContaAzul) return travaContaAzul;
  if (path === "/api/integrations/mercado-pago/webhook" && request.method === "POST") return handleMercadoPagoWebhook(request, env);
  if (path === "/api/cliente/payments/mercado-pago/preference" && request.method === "POST") return createMercadoPagoPreference(request, env);
  if (path === "/api/admin/integrations/credenciais") return credenciaisApi(request, env);
  if (path === "/api/admin/integrations/catalogo" && request.method === "GET") return catalogoApi(request, env);
  if (path === "/api/admin/integrations/config" && request.method === "POST") return salvarConfigApi(request, env);
  if (path === "/api/admin/integrations/testar-conexao" && request.method === "POST") return testarConexao(request, env);
  if (path === "/api/admin/integrations/estado" && request.method === "POST") return alterarEstadoIntegracao(request, env);
  if (path === "/api/cron/integracoes" && (request.method === "GET" || request.method === "POST")) return cronIntegracoes(request, env, ctx);
  if (path === "/api/cron/integracoes/crm" && request.method === "POST") return cronContinuacaoCrm(request, env, ctx);
  if (path === "/api/cron/integracoes/rd-webhooks" && (request.method === "GET" || request.method === "POST")) return cronFilaWebhooksRd(request, env, ctx);
  const contaAzulVinculos = await contaAzulVinculosApi(request, env);
  if (contaAzulVinculos) return contaAzulVinculos;
  const contaAzul = await contaAzulApi(request, env);
  if (contaAzul) return contaAzul;
  return null;
}

