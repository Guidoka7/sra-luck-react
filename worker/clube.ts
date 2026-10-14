/**
 * Clube de Vantagens — rotas da cliente e da equipe (admin).
 *
 * Regras de crédito (parcela em dia, indicação, 1ª parcela) vivem no banco
 * (migrations 048 e 075) e são idempotentes. Aqui ficam: leitura consolidada
 * para o app, envio de indicação, voucher (solicitar/baixar) e a operação da
 * equipe (confirmar indicações, anexar vouchers, ajustar pontuação).
 */
import { publicError } from "./http-security";
import type { createServiceSupabaseClient } from "./supabase";
import { detectarTipoArquivo } from "./arquivos";

type Db = ReturnType<typeof createServiceSupabaseClient>;

const BUCKET_VOUCHERS = "clube-vouchers";
const PADRAO = { pontosPrimeiraParcela: 50, pontosParcelaEmDia: 10, pontosIndicacao: 200 };
const CAMPANHA_TIPOS = new Set(["primeira_parcela", "parcela_em_dia", "indicacao", "resgate", "informativa"]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function hojeBrasil() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function lerCorpo(request: Request): Promise<Record<string, unknown>> {
  try { return await request.json() as Record<string, unknown>; } catch { return {}; }
}

export interface ConfigClube { pontosPrimeiraParcela: number; pontosParcelaEmDia: number; pontosIndicacao: number }

export function configDoBanco(linha: Record<string, unknown> | null | undefined): ConfigClube {
  const num = (valor: unknown, padrao: number) => (typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? valor : padrao);
  return {
    pontosPrimeiraParcela: num(linha?.pontos_primeira_parcela, PADRAO.pontosPrimeiraParcela),
    pontosParcelaEmDia: num(linha?.pontos_parcela_em_dia, PADRAO.pontosParcelaEmDia),
    pontosIndicacao: num(linha?.pontos_indicacao_venda, PADRAO.pontosIndicacao),
  };
}

type EventoPontos = { pontos: number; metadata?: Record<string, unknown> | null };
type ParcelaResumo = { numero_parcela: number; status: string; data_vencimento: string | null };

/** Progresso das missões a partir do extrato real de pontos e das parcelas. */
export function montarMissoes(eventos: EventoPontos[], parcelas: ParcelaResumo[], config: ConfigClube) {
  const doMotivo = (motivo: string) => eventos.filter((e) => e.metadata?.motivo === motivo);
  const emDia = doMotivo("parcela_em_dia");
  const indicacoes = doMotivo("indicacao_venda");
  const soma = (lista: EventoPontos[]) => lista.reduce((total, e) => total + Math.max(0, Number(e.pontos) || 0), 0);
  const proxima = parcelas
    .filter((p) => p.status !== "pago" && p.data_vencimento)
    .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)) || a.numero_parcela - b.numero_parcela)[0];
  return {
    primeiraParcela: {
      concluida: doMotivo("primeira_parcela").length > 0 || parcelas.some((p) => p.numero_parcela === 1 && p.status === "pago"),
      pontos: config.pontosPrimeiraParcela,
    },
    parcelaEmDia: {
      vezes: emDia.length,
      pontosGanhos: soma(emDia),
      pontosPorParcela: config.pontosParcelaEmDia,
      proxima: proxima ? { numero: proxima.numero_parcela, vencimento: proxima.data_vencimento } : null,
    },
    indicacao: { creditadas: indicacoes.length, pontosGanhos: soma(indicacoes), pontosPorIndicacao: config.pontosIndicacao },
  };
}

// ───────────────────────────── Cliente ─────────────────────────────

export async function clubeClienteApi(path: string, request: Request, db: Db, clienteId: string): Promise<Response | null> {
  if (path === "/api/cliente/credit-ops/club" && request.method === "GET") {
    const [saldoR, premiosR, extratoR, beneficiosR, indicacoesR, configR, parcelasR, resgatesR, campanhasR] = await Promise.all([
      db.from("cliente_pontos").select("saldo").eq("cliente_id", clienteId).maybeSingle(),
      db.from("clube_recompensas").select("*").eq("ativo", true).is("excluido_em", null).order("ordem").order("pontos"),
      db.from("cliente_pontos_eventos").select("*").eq("cliente_id", clienteId).order("created_at", { ascending: false }).limit(200),
      db.from("clube_beneficios_cliente").select("*").eq("cliente_id", clienteId),
      db.from("indicacoes_clientes").select("*").eq("indicador_cliente_id", clienteId).order("created_at", { ascending: false }),
      db.from("clube_config").select("*").eq("id", 1).maybeSingle(),
      db.from("boletos").select("numero_parcela,status,data_vencimento,ciclos_parcelamento!inner(ativo)").eq("ciclos_parcelamento.ativo",true).eq("cliente_id", clienteId),
      db.from("clube_resgates").select("id,pontos,status,created_at,clube_recompensas(titulo)").eq("cliente_id", clienteId).order("created_at", { ascending: false }).limit(30),
      db.from("clube_campanhas").select("id,chave,tipo,titulo,descricao,recompensa_texto,ativo,ordem,created_at").eq("ativo", true).is("excluido_em", null).order("ordem").order("created_at"),
    ]);
    const erro = saldoR.error ?? premiosR.error ?? extratoR.error ?? beneficiosR.error ?? indicacoesR.error ?? configR.error ?? parcelasR.error ?? resgatesR.error ?? campanhasR.error;
    if (erro) {
      console.error("Falha ao carregar Clube de Vantagens da cliente:", erro);
      return json({ erro: "Não foi possível carregar o Clube de Vantagens agora." }, 500);
    }
    const config = configDoBanco(configR.data as Record<string, unknown> | null);
    const extrato = (extratoR.data ?? []) as Array<Record<string, unknown>>;
    const indicacoes = (indicacoesR.data ?? []) as Array<Record<string, unknown>>;
    return json({
      saldo: Number(saldoR.data?.saldo ?? 0),
      config,
      recompensas: premiosR.data ?? [],
      campanhas: campanhasR.data ?? [],
      historico: extrato.slice(0, 50),
      missoes: montarMissoes(extrato as EventoPontos[], (parcelasR.data ?? []) as ParcelaResumo[], config),
      // O caminho do arquivo nunca vai para o navegador: só se há voucher anexado.
      beneficios: ((beneficiosR.data ?? []) as Array<Record<string, unknown>>).map(({ arquivo_path, arquivo_mime, arquivo_anexado_por, ...resto }) => ({
        ...resto,
        arquivo_disponivel: Boolean(arquivo_path),
      })),
      indicacoes: {
        confirmadas: indicacoes.filter((i) => i.status === "venda").length,
        emAnalise: indicacoes.filter((i) => i.status === "enviada" || i.status === "qualificada").length,
        itens: indicacoes.map((i) => ({
          id: i.id, nome_indicado: i.nome_indicado, status: i.status,
          pontos_creditados: i.pontos_creditados, created_at: i.created_at,
          status_atualizado_em: i.status_atualizado_em ?? null, pontos_creditados_em: i.pontos_creditados_em ?? null,
        })),
      },
      resgates: ((resgatesR.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: r.id, pontos: r.pontos, status: r.status, created_at: r.created_at,
        titulo: (r.clube_recompensas as { titulo?: string } | null)?.titulo ?? "Prêmio",
      })),
    });
  }

  if (path === "/api/cliente/credit-ops/referrals" && request.method === "POST") {
    const b = await lerCorpo(request);
    const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
    const telefone = String(b.telefone ?? "").trim();
    const digitos = telefone.replace(/\D/g, "");
    const consentimentoContato = b.consentimentoContato === true;
    if (nome.length < 2 || nome.length > 160) return json({ erro: "Informe o nome da sua amiga." }, 400);
    if (digitos.length < 10 || digitos.length > 13) return json({ erro: "Informe o WhatsApp com DDD, por exemplo (61) 99999-0000." }, 400);
    if (!consentimentoContato) return json({ erro: "Confirme que sua amiga autorizou o compartilhamento do contato com a Sra. Luck." }, 400);

    const { data: anteriores, error: erroAnteriores } = await db
      .from("indicacoes_clientes").select("telefone_indicado,status,created_at").eq("indicador_cliente_id", clienteId);
    if (erroAnteriores) return json({ erro: "Não foi possível enviar sua indicação agora." }, 500);
    const lista = (anteriores ?? []) as Array<{ telefone_indicado: string | null; status: string; created_at: string }>;
    if (lista.some((i) => i.status !== "invalidada" && (i.telefone_indicado ?? "").replace(/\D/g, "").slice(-10) === digitos.slice(-10))) {
      return json({ erro: "Você já indicou este número. Acompanhe o andamento na sua lista de indicações." }, 409);
    }
    const ultimas24h = lista.filter((i) => Date.now() - new Date(i.created_at).getTime() < 86_400_000).length;
    if (ultimas24h >= 10) return json({ erro: "Você atingiu o limite de indicações por hoje. Tente novamente amanhã." }, 429);

    const { data, error } = await db.from("indicacoes_clientes")
      .insert({
        indicador_cliente_id: clienteId,
        nome_indicado: nome,
        telefone_indicado: digitos,
        consentimento_contato: true,
        consentimento_registrado_em: new Date().toISOString(),
      })
      .select("id,nome_indicado,status,pontos_creditados,created_at").single();
    if (error) {
      console.error("Falha ao registrar indicação da cliente:", error);
      return json({ erro: "Não foi possível enviar sua indicação agora." }, 500);
    }
    return json({ indicacao: data }, 201);
  }

  const solicitar = path.match(/^\/api\/cliente\/credit-ops\/beneficios\/([^/]+)\/solicitar$/);
  if (solicitar && request.method === "POST") {
    const { data, error } = await db.from("clube_beneficios_cliente")
      .update({ solicitado_em: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", decodeURIComponent(solicitar[1])).eq("cliente_id", clienteId).eq("status", "disponivel").is("solicitado_em", null)
      .select("id,beneficio_key,status,solicitado_em").maybeSingle();
    if (error) { console.error("Falha ao solicitar voucher:", error); return json({ erro: "Não foi possível solicitar agora." }, 500); }
    if (!data) return json({ erro: "Este voucher já foi solicitado ou não está disponível." }, 409);
    await db.from("logs_alteracoes").insert({ usuario: `cliente:${clienteId}`, acao: "solicitou_voucher_clube", entidade: "clube_beneficios_cliente", entidade_id: data.id, detalhes: { beneficio_key: data.beneficio_key } });
    return json({ beneficio: data });
  }

  const arquivo = path.match(/^\/api\/cliente\/credit-ops\/beneficios\/([^/]+)\/arquivo$/);
  if (arquivo && request.method === "GET") {
    const { data } = await db.from("clube_beneficios_cliente").select("arquivo_path")
      .eq("id", decodeURIComponent(arquivo[1])).eq("cliente_id", clienteId).neq("status", "cancelado").maybeSingle();
    if (!data?.arquivo_path) return json({ erro: "Seu voucher ainda está sendo preparado pela equipe." }, 404);
    const { data: assinado, error } = await db.storage.from(BUCKET_VOUCHERS).createSignedUrl(data.arquivo_path, 300);
    if (error || !assinado?.signedUrl) return json({ erro: "Não foi possível abrir o voucher agora." }, 500);
    return json({ url: assinado.signedUrl });
  }

  return null;
}

// ───────────────────────────── Equipe (admin) ─────────────────────────────

const ERROS_INDICACAO: Array<[RegExp, string, number]> = [
  [/Status de indicacao invalido/, "Status inválido.", 400],
  [/Indicacao nao encontrada/, "Indicação não encontrada.", 404],
  [/Indicacao ja creditada/, "Esta indicação já gerou pontos e não pode mudar de status.", 409],
  [/Vincule a cliente/, "Vincule a cliente indicada para marcar como fechada.", 400],
  [/si mesma/, "A cliente não pode indicar a si mesma.", 400],
  [/Cliente indicada nao encontrada/, "Cliente indicada não encontrada.", 404],
  [/uq_indicacoes_indicado_venda/, "Esta cliente já está vinculada a outra indicação fechada.", 409],
];

export async function clubeAdminApi(path: string, request: Request, db: Db, usuario: string): Promise<Response | null> {
  if (path === "/api/admin/credit-ops/club/overview" && request.method === "GET") {
    const mesBrasil = hojeBrasil().slice(0, 7);
    const inicioMes = new Date(`${mesBrasil}-01T00:00:00-03:00`).toISOString();
    const [
      indicacoesR,
      vouchersR,
      configR,
      recompensasR,
      resgatesR,
      campanhasR,
      clientesClubeR,
      indicacoesAprovadasR,
      beneficiosResgatadosR,
      resgatesPendentesR,
      eventosMesR,
    ] = await Promise.all([
      db.from("indicacoes_clientes").select("*").order("created_at", { ascending: false }).limit(300),
      db.from("clube_beneficios_cliente").select("*").order("created_at", { ascending: false }).limit(300),
      db.from("clube_config").select("*").eq("id", 1).maybeSingle(),
      db.from("clube_recompensas").select("*").is("excluido_em", null).order("ordem").order("pontos"),
      db.from("clube_resgates").select("*").order("created_at", { ascending: false }).limit(300),
      db.from("clube_campanhas").select("*").is("excluido_em", null).order("ordem").order("created_at"),
      db.from("cliente_pontos").select("cliente_id", { count: "exact", head: true }),
      db.from("indicacoes_clientes").select("id", { count: "exact", head: true }).eq("status", "venda"),
      db.from("clube_resgates").select("id", { count: "exact", head: true }).neq("status", "cancelado"),
      db.from("clube_resgates").select("id", { count: "exact", head: true }).in("status", ["solicitado", "aprovado", "separacao"]),
      db.from("cliente_pontos_eventos")
        .select("cliente_id,tipo,pontos,metadata,created_at")
        .gte("created_at", inicioMes)
        .in("tipo", ["bonus", "indicacao"])
        .gt("pontos", 0)
        .limit(5000),
    ]);
    const erro =
      indicacoesR.error ?? vouchersR.error ?? configR.error ?? recompensasR.error ?? resgatesR.error ?? campanhasR.error ??
      clientesClubeR.error ?? indicacoesAprovadasR.error ?? beneficiosResgatadosR.error ??
      resgatesPendentesR.error ?? eventosMesR.error;
    if (erro) return json({ erro: publicError(erro) }, 500);

    const indicacoes = (indicacoesR.data ?? []) as Array<Record<string, unknown>>;
    const vouchers = (vouchersR.data ?? []) as Array<Record<string, unknown>>;
    const recompensas = (recompensasR.data ?? []) as Array<Record<string, unknown>>;
    const resgates = (resgatesR.data ?? []) as Array<Record<string, unknown>>;
    const eventosMes = (eventosMesR.data ?? []) as Array<Record<string, unknown>>;
    const ids = [...new Set([
      ...indicacoes.flatMap((i) => [i.indicador_cliente_id, i.indicado_cliente_id]),
      ...vouchers.map((v) => v.cliente_id),
      ...resgates.map((r) => r.cliente_id),
    ].filter(Boolean) as string[])];
    const clientesR = ids.length
      ? await db.from("clientes").select("id,nome_completo,telefone,cpf").in("id", ids)
      : { data: [] as Array<{ id: string; nome_completo: string; telefone: string | null; cpf: string | null }>, error: null };
    if (clientesR.error) return json({ erro: publicError(clientesR.error) }, 500);
    const porId = new Map((clientesR.data ?? []).map((c) => [c.id, c]));
    const recompensasPorId = new Map(recompensas.map((r) => [String(r.id), r]));

    const clientesPorMotivo = (motivo: string) => new Set(
      eventosMes
        .filter((e) => (e.metadata as Record<string, unknown> | null)?.motivo === motivo)
        .map((e) => String(e.cliente_id))
        .filter(Boolean),
    ).size;
    const resgatesMes = resgates.filter((r) => r.status !== "cancelado" && String(r.created_at ?? "") >= inicioMes);
    const clientesComResgateMes = new Set(resgatesMes.map((r) => String(r.cliente_id))).size;

    return json({
      config: configDoBanco(configR.data as Record<string, unknown> | null),
      metricas: {
        clientesClube: clientesClubeR.count ?? 0,
        missoesConcluidasMes: eventosMes.length + resgatesMes.length,
        indicacoesAprovadas: indicacoesAprovadasR.count ?? 0,
        beneficiosResgatados: beneficiosResgatadosR.count ?? 0,
        resgatesPendentes: resgatesPendentesR.count ?? 0,
        missoesPorTipo: {
          primeiraParcela: clientesPorMotivo("primeira_parcela"),
          parcelaEmDia: clientesPorMotivo("parcela_em_dia"),
          indicacao: clientesPorMotivo("indicacao_venda"),
          resgate: clientesComResgateMes,
        },
      },
      indicacoes: indicacoes.map((i) => ({
        ...i,
        indicador: porId.get(String(i.indicador_cliente_id)) ?? null,
        indicado: i.indicado_cliente_id ? porId.get(String(i.indicado_cliente_id)) ?? null : null,
      })),
      vouchers: vouchers.map(({ arquivo_path, ...v }) => ({ ...v, arquivo_disponivel: Boolean(arquivo_path), cliente: porId.get(String(v.cliente_id)) ?? null })),
      recompensas,
      campanhas: campanhasR.data ?? [],
      resgates: resgates.map((r) => ({
        ...r,
        cliente: porId.get(String(r.cliente_id)) ?? null,
        recompensa: recompensasPorId.get(String(r.recompensa_id)) ?? null,
      })),
    });
  }

  if (path === "/api/admin/credit-ops/club/clientes" && request.method === "GET") {
    const termo = new URL(request.url).searchParams.get("busca")?.trim() ?? "";
    if (termo.length < 2) return json({ clientes: [] });
    const digitos = termo.replace(/\D/g, "");
    const seguro = termo.replace(/[%,()]/g, " ");
    const filtro = digitos.length >= 3 ? `nome_completo.ilike.%${seguro}%,cpf.ilike.%${digitos}%,telefone.ilike.%${digitos}%` : `nome_completo.ilike.%${seguro}%`;
    const { data, error } = await db.from("clientes").select("id,nome_completo,cpf,telefone").or(filtro).order("nome_completo").limit(10);
    if (error) return json({ erro: publicError(error) }, 500);
    return json({ clientes: data ?? [] });
  }

  const indicacao = path.match(/^\/api\/admin\/credit-ops\/club\/referrals\/([^/]+)$/);
  if (indicacao && request.method === "POST") {
    const b = await lerCorpo(request);
    const { data, error } = await db.rpc("clube_atualizar_indicacao", {
      p_indicacao_id: decodeURIComponent(indicacao[1]),
      p_status: String(b.status ?? ""),
      p_indicado_cliente_id: b.indicadoClienteId ? String(b.indicadoClienteId) : null,
      p_observacao: typeof b.observacao === "string" ? b.observacao.slice(0, 500) : null,
      p_usuario: usuario,
    });
    if (error) {
      const mensagem = String(error.message ?? "");
      const conhecido = ERROS_INDICACAO.find(([re]) => re.test(mensagem));
      if (conhecido) return json({ erro: conhecido[1] }, conhecido[2]);
      return json({ erro: publicError(error) }, 500);
    }
    return json({ indicacao: data });
  }

  const voucherArquivo = path.match(/^\/api\/admin\/credit-ops\/club\/vouchers\/([^/]+)\/arquivo$/);
  if (voucherArquivo && request.method === "POST") {
    const id = decodeURIComponent(voucherArquivo[1]);
    const form = await request.formData();
    const arquivoEnviado = form.get("arquivo");
    if (!(arquivoEnviado instanceof File)) return json({ erro: "Selecione o arquivo do voucher." }, 400);
    if (arquivoEnviado.size > 10 * 1024 * 1024) return json({ erro: "O voucher deve ter no máximo 10 MB." }, 400);
    const bytes = new Uint8Array(await arquivoEnviado.arrayBuffer());
    const tipo = detectarTipoArquivo(bytes);
    if (!tipo) return json({ erro: "Envie um PDF, JPG, PNG ou WebP válido." }, 400);
    const { data: beneficio } = await db.from("clube_beneficios_cliente").select("id,cliente_id,status,arquivo_path").eq("id", id).maybeSingle();
    if (!beneficio) return json({ erro: "Voucher não encontrado." }, 404);
    if (beneficio.status === "cancelado") return json({ erro: "Este voucher foi cancelado." }, 409);
    const caminho = `${beneficio.cliente_id}/${id}/${crypto.randomUUID()}.${tipo.extensao}`;
    const { error: erroUpload } = await db.storage.from(BUCKET_VOUCHERS).upload(caminho, bytes, { contentType: tipo.mime, upsert: false });
    if (erroUpload) return json({ erro: publicError(erroUpload) }, 500);
    const { error: erroUpdate } = await db.from("clube_beneficios_cliente").update({
      arquivo_path: caminho, arquivo_mime: tipo.mime, arquivo_anexado_em: new Date().toISOString(), arquivo_anexado_por: usuario, updated_at: new Date().toISOString(),
    }).eq("id", id);
    if (erroUpdate) {
      await db.storage.from(BUCKET_VOUCHERS).remove([caminho]);
      return json({ erro: publicError(erroUpdate) }, 500);
    }
    if (beneficio.arquivo_path && beneficio.arquivo_path !== caminho) await db.storage.from(BUCKET_VOUCHERS).remove([beneficio.arquivo_path]);
    await db.from("logs_alteracoes").insert({ usuario, acao: "anexou_voucher_clube", entidade: "clube_beneficios_cliente", entidade_id: id, detalhes: { cliente_id: beneficio.cliente_id, tipo: tipo.mime, tamanho: arquivoEnviado.size } });
    // Aviso pelo caminho único (texto editável em Configurações > Notificações, com Web Push).
    const { error: avisoErro } = await db.rpc("notificar_cliente", { p_cliente_id: beneficio.cliente_id, p_evento: "clube_voucher_disponivel", p_vars: {}, p_referencia_id: id, p_chave_dedupe: null });
    if (avisoErro) {
      await db.from("notificacoes_cliente").insert({
        cliente_id: beneficio.cliente_id, tipo: "clube", titulo: "Seu voucher está disponível",
        mensagem: "A equipe liberou o seu voucher de consulta. Abra o Clube de Vantagens para visualizar.", emoji: "🎟️", destino: "clube", referencia_id: id,
      });
    }
    return json({ sucesso: true });
  }
  if (voucherArquivo && request.method === "GET") {
    const { data } = await db.from("clube_beneficios_cliente").select("arquivo_path").eq("id", decodeURIComponent(voucherArquivo[1])).maybeSingle();
    if (!data?.arquivo_path) return json({ erro: "Nenhum arquivo anexado." }, 404);
    const { data: assinado, error } = await db.storage.from(BUCKET_VOUCHERS).createSignedUrl(data.arquivo_path, 300);
    if (error || !assinado?.signedUrl) return json({ erro: "Não foi possível abrir o arquivo agora." }, 500);
    return json({ url: assinado.signedUrl });
  }

  if (path === "/api/admin/credit-ops/club/campanhas" && request.method === "POST") {
    const b = await lerCorpo(request);
    const titulo = String(b.titulo ?? "").trim().replace(/\s+/g, " ");
    const descricao = typeof b.descricao === "string" ? b.descricao.trim().slice(0, 500) || null : null;
    const tipo = String(b.tipo ?? "");
    const recompensaTexto = typeof b.recompensaTexto === "string" ? b.recompensaTexto.trim().slice(0, 120) || null : null;
    const ordem = Number.isInteger(Number(b.ordem)) ? Math.max(-10000, Math.min(10000, Number(b.ordem))) : 0;
    if (titulo.length < 2 || titulo.length > 120) return json({ erro: "Informe um nome de campanha entre 2 e 120 caracteres." }, 400);
    if (!CAMPANHA_TIPOS.has(tipo)) return json({ erro: "Tipo de campanha inválido." }, 400);
    const { data, error } = await db.from("clube_campanhas").insert({
      titulo, descricao, tipo, recompensa_texto: tipo === "informativa" ? recompensaTexto : null,
      ordem, ativo: b.ativo !== false,
    }).select("*").single();
    if (error) return json({ erro: publicError(error) }, 500);
    await db.from("logs_alteracoes").insert({ usuario, acao: "criou_campanha_clube", entidade: "clube_campanhas", entidade_id: data.id, detalhes: { tipo, titulo } });
    return json({ campanha: data }, 201);
  }

  const campanha = path.match(/^\/api\/admin\/credit-ops\/club\/campanhas\/([^/]+)$/);
  if (campanha && request.method === "PATCH") {
    const id = decodeURIComponent(campanha[1]);
    const b = await lerCorpo(request);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ("titulo" in b) {
      const titulo = String(b.titulo ?? "").trim().replace(/\s+/g, " ");
      if (titulo.length < 2 || titulo.length > 120) return json({ erro: "Informe um nome de campanha entre 2 e 120 caracteres." }, 400);
      patch.titulo = titulo;
    }
    if ("descricao" in b) patch.descricao = typeof b.descricao === "string" ? b.descricao.trim().slice(0, 500) || null : null;
    if ("tipo" in b) {
      const tipo = String(b.tipo ?? "");
      if (!CAMPANHA_TIPOS.has(tipo)) return json({ erro: "Tipo de campanha inválido." }, 400);
      patch.tipo = tipo;
      if (tipo !== "informativa") patch.recompensa_texto = null;
    }
    if ("recompensaTexto" in b && (patch.tipo === "informativa" || !("tipo" in b))) patch.recompensa_texto = typeof b.recompensaTexto === "string" ? b.recompensaTexto.trim().slice(0, 120) || null : null;
    if ("ordem" in b) patch.ordem = Number.isInteger(Number(b.ordem)) ? Math.max(-10000, Math.min(10000, Number(b.ordem))) : 0;
    if ("ativo" in b) patch.ativo = b.ativo === true;
    const { data, error } = await db.from("clube_campanhas").update(patch).eq("id", id).is("excluido_em", null).select("*").maybeSingle();
    if (error) return json({ erro: publicError(error) }, 500);
    if (!data) return json({ erro: "Campanha não encontrada." }, 404);
    await db.from("logs_alteracoes").insert({ usuario, acao: "alterou_campanha_clube", entidade: "clube_campanhas", entidade_id: id, detalhes: { campos: Object.keys(patch).filter((k) => k !== "updated_at") } });
    return json({ campanha: data });
  }
  if (campanha && request.method === "DELETE") {
    const id = decodeURIComponent(campanha[1]);
    const { data, error } = await db.from("clube_campanhas").update({ ativo: false, excluido_em: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).is("excluido_em", null).select("id,titulo").maybeSingle();
    if (error) return json({ erro: publicError(error) }, 500);
    if (!data) return json({ erro: "Campanha não encontrada." }, 404);
    await db.from("logs_alteracoes").insert({ usuario, acao: "excluiu_campanha_clube", entidade: "clube_campanhas", entidade_id: id, detalhes: { titulo: data.titulo } });
    return json({ sucesso: true });
  }

  const resgateStatus = path.match(/^\/api\/admin\/credit-ops\/club\/resgates\/([^/]+)\/status$/);
  if (resgateStatus && request.method === "POST") {
    const b = await lerCorpo(request);
    const status = String(b.status ?? "");
    if (!["aprovado", "separacao", "entregue", "cancelado"].includes(status)) return json({ erro: "Status de resgate inválido." }, 400);
    const { data, error } = await db.rpc("clube_atualizar_resgate", {
      p_resgate_id: decodeURIComponent(resgateStatus[1]),
      p_status: status,
      p_usuario: usuario,
    });
    if (error) {
      const mensagem = String(error.message ?? "");
      if (/Resgate nao encontrado/.test(mensagem)) return json({ erro: "Resgate não encontrado." }, 404);
      if (/Transicao de resgate invalida/.test(mensagem) || /Resgate ja finalizado/.test(mensagem)) return json({ erro: "Este resgate não permite essa alteração de status." }, 409);
      return json({ erro: publicError(error) }, 500);
    }
    return json({ resgate: data });
  }

  if (path === "/api/admin/credit-ops/club/config" && request.method === "POST") {
    const b = await lerCorpo(request);
    const valor = (campo: unknown) => {
      const n = Number(campo);
      return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
    };
    const patch = {
      pontos_primeira_parcela: valor(b.pontosPrimeiraParcela),
      pontos_parcela_em_dia: valor(b.pontosParcelaEmDia),
      pontos_indicacao_venda: valor(b.pontosIndicacao),
    };
    if (Object.values(patch).some((v) => v === null)) return json({ erro: "Informe pontuações inteiras entre 0 e 100.000." }, 400);
    const { data, error } = await db.from("clube_config").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1).select("*").single();
    if (error) return json({ erro: publicError(error) }, 500);
    await db.from("logs_alteracoes").insert({ usuario, acao: "alterou_pontuacao_clube", entidade: "clube_config", entidade_id: null, detalhes: patch });
    return json({ config: configDoBanco(data as Record<string, unknown>) });
  }

  return null;
}
