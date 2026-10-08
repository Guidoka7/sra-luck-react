import { rotinaAgendadaAutorizada } from "./cron-auth";
import { gravarContatos, gravarNegociacoes } from "./crm-espelho";
import { validarCrmIncremental } from "./crm-validacao";
import { obterCredencialParaValidacao, salvarCredencialInterna } from "./integrations-credenciais";
import { arrayValue, objectValue, stringValue } from "./rd-station-readonly";
import { createServiceSupabaseClient, type Env } from "./supabase";

const responder = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

async function fetchRd(url: string, init: RequestInit) {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) }); }
  catch (erro) {
    if (erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError")) throw new Error("RD_TIMEOUT");
    throw new Error("RD_NETWORK_ERROR");
  }
}

/** Autorização do agendador permite um teste explícito mesmo com a importação automática desligada. */
export async function validacaoCrmApi(request: Request, env: Env) {
  if (!(await rotinaAgendadaAutorizada(request, env))) return responder({ erro: "Não autorizado." }, 401);
  const db = createServiceSupabaseClient(env);
  if (request.method === "GET") {
    const { data, error } = await db.rpc("integracoes_monitoramento");
    return error ? responder({ erro: "CRM_MONITORAMENTO_INDISPONIVEL" }, 503) : responder(data);
  }
  let desde: string | undefined;
  try {
    const body = objectValue(await request.json());
    if (body.desde !== undefined && typeof body.desde !== "string") return responder({ erro: "CRM_VALIDACAO_PERIODO_INVALIDO" }, 400);
    desde = body.desde as string | undefined;
  } catch { return responder({ erro: "CRM_VALIDACAO_JSON_INVALIDO" }, 400); }
  let token: string | null = null;
  let renovado = false;
  const credencial = (chave: string) => obterCredencialParaValidacao(env, "rd_station", chave);
  const renovar = async () => {
    const [clientId, clientSecret, refresh] = await Promise.all([credencial("client_id"), credencial("client_secret"), credencial("refresh_token")]);
    if (!clientId || !clientSecret || !refresh) throw new Error("RD_OAUTH_CLIENT_NOT_CONFIGURED");
    const response = await fetchRd("https://api.rd.services/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" }),
    });
    if (!response.ok) throw new Error(`RD_OAUTH_HTTP_${response.status}`);
    const dados = objectValue(await response.json());
    const access = stringValue(dados.access_token), novoRefresh = stringValue(dados.refresh_token);
    if (!access || !novoRefresh) throw new Error("RD_TOKEN_RESPONSE_INVALID");
    await salvarCredencialInterna(env, "rd_station", "access_token", access, "sistema:validacao_crm");
    await salvarCredencialInterna(env, "rd_station", "refresh_token", novoRefresh, "sistema:validacao_crm");
    const segundos = Math.max(60, Number(dados.expires_in) || 7200);
    await salvarCredencialInterna(env, "rd_station", "token_expires_at", new Date(Date.now() + segundos * 1000).toISOString(), "sistema:validacao_crm");
    token = access;
  };
  try {
    return responder(await validarCrmIncremental({
      reservar: async () => {
        const { data, error } = await db.rpc("integracao_tentar_trava", { p_nome: "crm_validacao_segura", p_segundos: 120 });
        if (error) throw new Error("CRM_VALIDACAO_TRAVA_INDISPONIVEL");
        return data === true;
      },
      liberar: async () => { await db.rpc("integracao_liberar_trava", { p_nome: "crm_validacao_segura" }); },
      ler: async (recurso, inicio, limite) => {
        token ??= await credencial("access_token") || await credencial("api_access_token");
        if (!token) throw new Error("RD_ACCESS_TOKEN_MISSING");
        const dataFiltro = inicio.slice(0, 19).replace("T", " ");
        const query = new URLSearchParams({ "page[number]": "1", "page[size]": String(limite), filter: `updated_at:>=\"${dataFiltro}\"` });
        // Contatos documentam ordenação por created_at; updated_at é filtro, não ordenação.
        query.set(recurso === "deals" ? "sort[updated_at]" : "sort[created_at]", "asc");
        const executar = () => fetchRd(`https://api.rd.services/crm/v2/${recurso}?${query}`, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
        let response = await executar();
        if (response.status === 401 && !renovado) { renovado = true; await renovar(); response = await executar(); }
        if (response.status === 400 || response.status === 422) throw new Error("RD_INCREMENTAL_RECUSADO");
        if (!response.ok) throw new Error(`RD_${recurso.toUpperCase()}_HTTP_${response.status}`);
        const dados = objectValue(await response.json());
        if (!Array.isArray(dados.data)) throw new Error("RD_RESPONSE_INVALID");
        const registros = arrayValue(dados.data).map(objectValue).filter((r) => stringValue(r.id));
        if (registros.some((r) => !Number.isFinite(Date.parse(stringValue(r.updated_at))) || Date.parse(stringValue(r.updated_at)) < Date.parse(inicio) - 1000)) {
          throw new Error("RD_FILTRO_INCREMENTAL_NAO_COMPROVADO");
        }
        return registros;
      },
      gravar: async (negociacoes, contatos, vistaEm) => {
        await gravarNegociacoes(db, negociacoes, vistaEm);
        await gravarContatos(db, contatos, vistaEm);
      },
      registrar: async (resultado) => {
        const { error } = await db.from("integracao_catalogos").upsert({
          provedor: "rd_station", chave: "crm_validacao_segura", dados: resultado,
          atualizado_em: resultado.validadaEm, erro: null, erro_em: null,
        }, { onConflict: "provedor,chave" });
        if (error) throw new Error("CRM_VALIDACAO_REGISTRO_FALHOU");
      },
    }, desde));
  } catch (erro) {
    const codigo = erro instanceof Error && /^(RD|CRM)_[A-Z0-9_]+$/.test(erro.message) ? erro.message : "CRM_VALIDACAO_FALHOU";
    const status = codigo.endsWith("PERIODO_INVALIDO") ? 400 : codigo.endsWith("EM_ANDAMENTO") ? 409 : 503;
    return responder({ erro: codigo, varreduraCompleta: false }, status);
  }
}
