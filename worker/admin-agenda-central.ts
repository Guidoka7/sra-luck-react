import { opcoesAcessoApp, regrasOperacionais } from "./regras-operacionais";
import { publicError } from "./http-security";
import { buscarColaboradorAdminAtivo, exigirAdmin, PERMISSOES_ADMIN, temPermissaoAdmin } from "./admin-auth";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { exigirLeituraCompleta, lerTodasAsLinhas, MENSAGEM_LEITURA_TRUNCADA } from "./supabase-paginacao";
import { agoraSaoPaulo } from "./surgery-release";
import { ADMIN_COOKIE_NAME, getCookie, verificarTokenAdmin } from "./session";
import { percentualElegibilidade, requiredPaid } from "./agenda-elegibilidade";
import { getAppAccessRequirements } from "./app-access";
import { carregarEtapaOperacional, carregarEtapasOperacionais, registrarEtapaOperacional } from "./etapa-operacional";
import { etapaOperacionalValida } from "../src/lib/etapaOperacional";
import { disponibilidadeFluxo, fluxoValido, obterFluxo, proximoMarcoDoFluxo, resolverProgressao, FLUXOS_REAIS, type FluxoContexto } from "../src/lib/fluxoEtapa";

/**
 * V46 — Central de acompanhamento. Construído em cima da "Agenda
 * operacional definitiva" (migration_060-063, aplicada ao banco pela
 * branch feat/cliente-detail-drawer mas não commitada em main) + as
 * correções de migration_064_agenda_v46_regras_definitivas.sql (5 dias
 * úteis, elegibilidade tiered, solicitação explícita, teto reforçado,
 * responsável, pagamento final). Toda regra de negócio vive nas funções
 * SQL (agendar_data, agenda_confirmar_levantamento, agenda_confirmar_
 * previsao, agenda_registrar_comparecimento, agenda_registrar_quitacao,
 * agenda_tentar_liberar_cirurgia, agenda_reservar_cirurgia e as novas
 * desta migration) — este arquivo só busca dados, formata para o shell
 * novo e chama essas funções via RPC. Nenhuma regra é reimplementada aqui.
 *
 * Separado de worker/admin-surgery-flow.ts porque este último ainda
 * alimenta `/admin/visao-geral` com leituras da linhagem histórica paralela
 * (previsao_liberacao_financeira/data_cirurgia, migration_028/039/041) — um
 * domínio de dados genuinamente diferente, não "regra antiga" a corrigir
 * aqui. As escritas dessa linhagem que chamavam agendar_cirurgia_data (e o
 * /ciclo) respondem 410 desde a auditoria de 06/11/2026 (SL-09).
 */

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function one<T = any>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try { return (await request.json()) as Record<string, unknown>; } catch { return {}; }
}

function origemSegura(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

async function carregarSessaoAdmin(request: Request, env: Env) {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  return verificarTokenAdmin(getCookie(request, ADMIN_COOKIE_NAME), env.CLIENTE_SESSION_SECRET);
}

async function exigirPermissaoFinanceira(adminId: string, env: Env): Promise<Response | null> {
  try {
    const colaborador = await buscarColaboradorAdminAtivo(adminId, env);
    if (!colaborador || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.FINANCEIRO_BAIXA_MANUAL)) {
      return json({ erro: "Seu papel não tem permissão para confirmar quitações ou pagamentos." }, 403);
    }
    return null;
  } catch {
    return json({ erro: "Não foi possível validar sua permissão agora." }, 503);
  }
}

async function exigirPermissaoAgenda(adminId: string, env: Env): Promise<Response | null> {
  try {
    const colaborador = await buscarColaboradorAdminAtivo(adminId, env);
    if (!colaborador || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.AGENDA_GERENCIAR)) {
      return json({ erro: "Seu papel não tem permissão para gerenciar a agenda." }, 403);
    }
    return null;
  } catch {
    return json({ erro: "Não foi possível validar sua permissão agora." }, 503);
  }
}

function erroPadrao(error: any, mapa: Record<string, string>) {
  const mensagem = String(error?.message ?? "");
  for (const [codigo, texto] of Object.entries(mapa)) {
    if (mensagem.includes(codigo)) return json({ erro: texto }, 409);
  }
  console.error("Falha na Central de acompanhamento:", error);
  return json({ erro: "Não foi possível concluir a operação." }, 500);
}

const ERROS_CIRURGIA = {
  AGENDAMENTO_NAO_ENCONTRADO: "O agendamento não está mais disponível para alteração.",
  AGENDA_CIRURGICA_NAO_LIBERADA: "A agenda cirúrgica ainda não foi liberada para esta cliente.",
  ANTES_DA_PREVISAO: "A data escolhida é anterior à previsão cirúrgica confirmada.",
  DATA_PASSADA: "Escolha uma data futura.",
  DATA_CIRURGIA_INDISPONIVEL: "Essa data não foi liberada pela equipe ou já não está disponível.",
  VAGAS_ESGOTADAS: "As vagas dessa data acabaram de se esgotar.",
  HORARIO_OCUPADO: "Esse horário acabou de ser ocupado nessa data.",
  HORARIO_INVALIDO: "Escolha um horário válido.",
  HORARIO_NAO_LIBERADO: "Esse horário não está liberado para a data.",
  HORARIO_ESGOTADO: "O horário já foi reservado por outra cliente.",
  HORARIO_ENCERRADO: "Esse horário já passou. Escolha um horário futuro.",
  HORARIO_COM_AGENDAMENTO: "Não é possível fechar um horário com uma assinatura agendada.",
  TETO_MENSAL_EXCEDIDO: "O teto mensal em carta de crédito para cirurgias já foi atingido nesse mês. Escolha uma data em outro mês.",
  CIRURGIA_NAO_AGENDADA: "A cirurgia ainda não foi agendada.",
  PREVISAO_INVALIDA: "A previsão precisa ser igual ou posterior à data dos termos e não pode estar no passado.",
  DATA_TERMOS_NAO_ENCONTRADA: "Não foi possível localizar a data dos termos deste agendamento.",
  PERCENTUAL_MINIMO_NAO_ATINGIDO: "A cliente ainda não atingiu o percentual mínimo de parcelas pagas.",
  CONDICOES_NAO_ATENDIDAS: "Comparecimento e quitação precisam estar confirmados antes de liberar a agenda cirúrgica.",
  AJUSTE_PRAZO_INVALIDO: "O ajuste de prazo precisa ser 1, 3 ou 5 dias úteis.",
  PREVISAO_NAO_CONFIRMADA: "Confirme a previsão cirúrgica antes de registrar comparecimento/quitação.",
  FORMA_QUITACAO_NAO_ESCOLHIDA: "A cliente ainda não escolheu a forma de pagamento do saldo.",
  QUITACAO_JA_CONFIRMADA: "A quitação já havia sido confirmada.",
  DATA_INDISPONIVEL: "Essa data não está mais disponível.",
};


export type EtapaCentral = "preEligibility" | "financialReview" | "termsConfirmed" | "financialRelease" | "surgeryConfirmed" | "concluido";

/**
 * Etapa V46 da cliente — implementação única usada pela Central, pelo drawer
 * e pela Visão geral. Sem solicitação explícita, mesmo já elegível, a cliente
 * permanece em preEligibility (ver migration_064).
 */
export function etapaCentral(params: {
  processoConcluidoEm: string | null | undefined;
  dataCirurgia: string | null | undefined;
  dataTermos: string | null | undefined;
  liberacaoFinanceiraSolicitadaEm: string | null | undefined;
}, hoje: string): EtapaCentral {
  if (params.processoConcluidoEm) return "concluido";
  if (params.dataCirurgia) return "surgeryConfirmed";
  if (params.dataTermos && params.dataTermos <= hoje) return "financialRelease";
  if (params.dataTermos) return "termsConfirmed";
  if (params.liberacaoFinanceiraSolicitadaEm != null) return "financialReview";
  return "preEligibility";
}

export function prazoCirurgico(comparecimentoEm: string | null, quitacaoEm: string | null, ajusteDias: number): string | null {
  if (!comparecimentoEm || !quitacaoEm) return null;
  const base = comparecimentoEm.slice(0, 10) >= quitacaoEm.slice(0, 10) ? comparecimentoEm.slice(0, 10) : quitacaoEm.slice(0, 10);
  // Mesmo prazo configurável que o banco usa (regras_operacionais, migration_094).
  return adicionarDiasUteis(base, regrasOperacionais().prazoLiberacaoDiasUteis + Math.max(0, ajusteDias || 0));
}
function adicionarDiasUteis(dataIso: string, dias: number): string {
  const [y, m, d] = dataIso.split("-").map(Number);
  const data = new Date(Date.UTC(y, m - 1, d));
  let adicionados = 0;
  while (adicionados < dias) {
    data.setUTCDate(data.getUTCDate() + 1);
    const wd = data.getUTCDay();
    if (wd !== 0 && wd !== 6) adicionados++;
  }
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}-${String(data.getUTCDate()).padStart(2, "0")}`;
}

// Campos somente leitura expostos para a Central V46 (já persistidos; nenhum
// deles participa de regra — as regras continuam nas funções SQL).
function camposLeitura(cliente: any, agendamento: any, proximaParcelaEm: string | null, solicitacao: any, totalParcelas: number) {
  return {
    parcelasNecessarias: requiredPaid(totalParcelas || 12),
    percentualRegra: percentualElegibilidade(totalParcelas || 12),
    statusCirurgia: cliente.status_cirurgia ?? null,
    custeioStatus: solicitacao?.status ?? null,
    custeioForma: solicitacao?.forma_custeio ?? null,
    custeioSaldo: solicitacao?.saldo_restante != null ? Number(solicitacao.saldo_restante) : null,
    statusRevisaoFinanceira: cliente.status_revisao_financeira ?? null,
    financeiroConfirmadoEm: cliente.financeiro_confirmado_em ?? null,
    custeioConfirmadoEm: cliente.custeio_confirmado_em ?? null,
    proximaParcelaEm,
    termosAssinadosEm: agendamento?.termos_assinados_em ?? null,
    comparecimentoEm: agendamento?.comparecimento_em ?? null,
    quitacaoEm: agendamento?.quitacao_em ?? null,
    prazoAjusteDias: Number(agendamento?.agenda_cirurgica_prazo_ajuste_dias ?? 0),
    agendaCirurgicaLiberadaManualmente: agendamento?.agenda_cirurgica_liberada_manualmente === true,
    horarioCirurgia: agendamento?.horario_cirurgia ? String(agendamento.horario_cirurgia).slice(0, 5) : null,
    cirurgiaEscolhidaEm: agendamento?.cirurgia_escolhida_em ?? null,
    processoConcluidoEm: agendamento?.processo_concluido_em ?? null,
  };
}

// A liberação automática após o prazo V46 é processada pelo cron do banco
// (migration_065). GETs desta API são somente leitura: visualizar a Central
// nunca deve causar mutação de estado.

// ----------------------------------------------------------------------------
// Visão geral: 5 filas operacionais.
// ----------------------------------------------------------------------------
async function visaoGeral(env: Env) {
  const db = createServiceSupabaseClient(env);
  const hoje = agoraSaoPaulo().data;

  // Leituras paginadas: sem range o PostgREST devolveria só 1.000 linhas e as
  // filas sairiam incompletas sem aviso. Passar do teto vira erro explícito.
  const clientesResult = await lerTodasAsLinhas<any>(() => db.from("clientes")
    .select("id,nome_completo,cpf,data_nascimento,data_fechamento_contrato,procedimento,valor_contrato,quantidade_parcelas,status_revisao_financeira,financeiro_confirmado_em,data_atingiu_percentual,liberacao_financeira_solicitada_em,custeio_confirmado_em,status_cirurgia,ativo,acesso_app_liberado,acesso_app_liberado_em,updated_at")
    .eq("ativo", true)
    .order("nome_completo", { ascending: true }));
  if (clientesResult.error) return json({ erro: publicError(clientesResult.error) }, 500);
  if (clientesResult.truncado) return json({ erro: MENSAGEM_LEITURA_TRUNCADA }, 500);
  const clientes = clientesResult.data;

  const clienteIds = clientes.map((c: any) => c.id);
  const safeIds = clienteIds.length ? clienteIds : ["00000000-0000-0000-0000-000000000000"];
  const [agendamentosResult, boletosResult, solicitacoesResult] = await Promise.all([
    lerTodasAsLinhas<any>(() => db.from("agendamentos")
      .select("id,cliente_id,status,horario_termos,termos_assinados_em,termos_responsavel,comparecimento_status,comparecimento_em,quitacao_status,quitacao_em,previsao_cirurgia,previsao_cirurgia_confirmada_em,agenda_cirurgica_liberada_em,agenda_cirurgica_liberada_manualmente,agenda_cirurgica_prazo_ajuste_dias,data_cirurgia,horario_cirurgia,cirurgia_escolhida_em,valor_contrato,pagamento_cirurgia_confirmado_em,processo_concluido_em,created_at,datas(data)")
      .in("cliente_id", safeIds)
      .in("status", ["confirmado", "realizado"])
      .order("created_at", { ascending: false })),
    lerTodasAsLinhas<any>(() => db.from("boletos").select("cliente_id,status,data_vencimento").in("cliente_id", safeIds)),
    lerTodasAsLinhas<any>(() => db.from("solicitacoes_liberacao_financeira").select("cliente_id,status,forma_custeio,saldo_restante,created_at,updated_at").in("cliente_id", safeIds).order("created_at", { ascending: false })),
  ]);
  if (agendamentosResult.error) return json({ erro: publicError(agendamentosResult.error) }, 500);
  if (agendamentosResult.truncado || boletosResult.truncado || solicitacoesResult.truncado) return json({ erro: MENSAGEM_LEITURA_TRUNCADA }, 500);
  // Parcelas e solicitações seguem como antes: erro nessas leituras vira lista vazia.
  const agendamentosBrutos = agendamentosResult.data;
  const boletos = boletosResult.data;
  const solicitacoes = solicitacoesResult.data;
  // Leituras de apoio (somente exibição): falha aqui não derruba as filas.
  const [retornos, disponibilidade, etapasOperacionais] = await Promise.all([
    carregarRetornos(db, safeIds).catch(() => new Map<string, RetornoTermos>()),
    carregarDisponibilidade(db, hoje).catch(() => null),
    carregarEtapasOperacionais(db, safeIds),
  ]);
  const solicitacaoPorCliente = new Map<string, any>();
  for (const sl of solicitacoes ?? []) if (!solicitacaoPorCliente.has(sl.cliente_id)) solicitacaoPorCliente.set(sl.cliente_id, sl);

  const agendamentos = agendamentosBrutos ?? [];

  const agendamentoPorCliente = new Map<string, any>();
  for (const a of agendamentos ?? []) {
    if (!agendamentoPorCliente.has(a.cliente_id)) agendamentoPorCliente.set(a.cliente_id, a);
  }
  const parcelasPorCliente = new Map<string, { total: number; pagas: number; proxima: string | null }>();
  for (const b of boletos ?? []) {
    const atual = parcelasPorCliente.get(b.cliente_id) ?? { total: 0, pagas: 0, proxima: null };
    atual.total += 1;
    if (b.status === "pago") atual.pagas += 1;
    else if (b.data_vencimento && (!atual.proxima || b.data_vencimento < atual.proxima)) atual.proxima = b.data_vencimento;
    parcelasPorCliente.set(b.cliente_id, atual);
  }

  const filas = { preEligibility: [] as any[], financialReview: [] as any[], termsConfirmed: [] as any[], financialRelease: [] as any[], surgeryConfirmed: [] as any[] };

  for (const cliente of clientes ?? []) {
    const agendamento = agendamentoPorCliente.get(cliente.id) ?? null;
    const dataTermos = agendamento ? one(agendamento.datas)?.data ?? null : null;
    const parcelas = parcelasPorCliente.get(cliente.id) ?? { total: cliente.quantidade_parcelas ?? 0, pagas: 0, proxima: null };
    const minimo = requiredPaid(parcelas.total || cliente.quantidade_parcelas || 12);
    const faltam = Math.max(0, minimo - parcelas.pagas);
    const appAccess = getAppAccessRequirements({
      name: cliente.nome_completo,
      cpf: cliente.cpf,
      birthDate: cliente.data_nascimento,
    closingDate: cliente.data_fechamento_contrato,
      installmentCount: parcelas.total || cliente.quantidade_parcelas || 0,
      procedure: cliente.procedimento,
    }, undefined, opcoesAcessoApp());

    // status_revisao_financeira/financeiro_confirmado_em não entram aqui de
    // propósito (ver comentário em migration_064: conceitos diferentes).
    const etapa = etapaCentral({
      processoConcluidoEm: agendamento?.processo_concluido_em,
      dataCirurgia: agendamento?.data_cirurgia,
      dataTermos,
      liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em,
    }, hoje);
    // Direcionamento modifica apenas a fila operacional, sem reabrir
    // contrato concluído nem apagar fatos financeiros/cirúrgicos.
    if (etapa === "concluido") continue;
    const direcionamentoSalvo = etapasOperacionais.get(cliente.id) ?? null;
    const solicitacaoAtual = solicitacaoPorCliente.get(cliente.id);
    const fluxoAtual = direcionamentoSalvo?.fluxo
      ? resolverProgressao(direcionamentoSalvo.fluxo,direcionamentoSalvo.em,{
        parcelasPagas:parcelas.pagas,
        parcelasIniciais:Number(direcionamentoSalvo.marcoInicial??parcelas.pagas),
        parcelasNecessarias:minimo,
        solicitacaoEm:cliente.liberacao_financeira_solicitada_em,
        revisaoStatus:cliente.status_revisao_financeira,
        revisaoAtualizadaEm:cliente.updated_at,
        custeioAtualizadoEm:solicitacaoAtual?.updated_at,
        custeioStatus:solicitacaoAtual?.status,
        termosCriadosEm:agendamento?.created_at,
        assinaturaEm:agendamento?.comparecimento_em ?? agendamento?.termos_assinados_em,
        quitacaoEm:agendamento?.quitacao_em,
        liberacaoCirurgicaEm:agendamento?.agenda_cirurgica_liberada_em,
        cirurgiaEscolhidaEm:agendamento?.cirurgia_escolhida_em,
        conclusaoEm:agendamento?.processo_concluido_em,
        agendaTermosLiberada:cliente.status_revisao_financeira==="aprovada" && Boolean(solicitacaoAtual?.id),
      }) : null;
    const direcionamento = direcionamentoSalvo && fluxoAtual
      ? {...direcionamentoSalvo,fluxo:fluxoAtual,etapa:obterFluxo(fluxoAtual).etapa}
      : null;
    const estagio: keyof typeof filas = direcionamento?.etapa ?? etapa;

    const cartao = {
      id: cliente.id,
      etapaOperacional: direcionamento,
      etapaCalculada: etapa,
      nome: cliente.nome_completo,
      cpf: cliente.cpf,
      procedimento: cliente.procedimento,
      liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em ?? null,
      ativo: cliente.ativo === true,
      acessoAppLiberado: cliente.acesso_app_liberado === true,
      acessoAppLiberadoEm: cliente.acesso_app_liberado_em ?? null,
      appAccess,
      cartaDeCredito: Number(agendamento?.valor_contrato ?? cliente.valor_contrato ?? 0),
      totalParcelas: parcelas.total || cliente.quantidade_parcelas || 0,
      parcelasPagas: parcelas.pagas,
      parcelasFaltantes: faltam,
      agendamentoId: agendamento?.id ?? null,
      dataTermos,
      horarioTermos: agendamento?.horario_termos ? String(agendamento.horario_termos).slice(0, 5) : null,
      termosResponsavel: agendamento?.termos_responsavel ?? null,
      comparecimentoStatus: agendamento?.comparecimento_status ?? "pendente",
      quitacaoStatus: agendamento?.quitacao_status ?? "pendente",
      previsaoCirurgia: agendamento?.previsao_cirurgia ?? null,
      previsaoConfirmadaEm: agendamento?.previsao_cirurgia_confirmada_em ?? null,
      agendaCirurgicaLiberadaEm: agendamento?.agenda_cirurgica_liberada_em ?? null,
      dataCirurgia: agendamento?.data_cirurgia ?? null,
      pagamentoCirurgiaConfirmadoEm: agendamento?.pagamento_cirurgia_confirmado_em ?? null,
      prazoCirurgico: agendamento ? prazoCirurgico(agendamento.comparecimento_em, agendamento.quitacao_em, agendamento.agenda_cirurgica_prazo_ajuste_dias ?? 0) : null,
      ...camposLeitura(cliente, agendamento, parcelas.proxima, solicitacaoPorCliente.get(cliente.id) ?? null, parcelas.total || cliente.quantidade_parcelas || 0),
      // Só interessa enquanto a cliente não tem novo agendamento de termos.
      retornoTermos: estagio === "financialReview" ? retornos.get(cliente.id) ?? null : null,
    };
    filas[estagio].push(cartao);
  }

  filas.termsConfirmed.sort((a, b) => `${a.dataTermos ?? "9999"} ${a.horarioTermos ?? ""}`.localeCompare(`${b.dataTermos ?? "9999"} ${b.horarioTermos ?? ""}`));
  filas.financialRelease.sort((a, b) => `${a.dataTermos ?? "9999"} ${a.horarioTermos ?? ""}`.localeCompare(`${b.dataTermos ?? "9999"} ${b.horarioTermos ?? ""}`));
  filas.surgeryConfirmed.sort((a, b) => `${a.dataCirurgia ?? "9999"}`.localeCompare(`${b.dataCirurgia ?? "9999"}`));

  return json({ hoje, filas, disponibilidade });
}

type RetornoTermos = { agendamentoId: string; motivo: "ausencia" | "sem_quitacao"; em: string; dataTermos: string | null };

/**
 * Último agendamento de termos cancelado por ausência ou saldo não quitado
 * (agenda_registrar_comparecimento/agenda_registrar_quitacao cancelam o
 * agendamento e a cliente volta a escolher uma data no app).
 */
async function carregarRetornos(db: ReturnType<typeof createServiceSupabaseClient>, clienteIds: string[]) {
  const data = exigirLeituraCompleta(await lerTodasAsLinhas<any>(() => db.from("agendamentos")
    .select("id,cliente_id,comparecimento_status,comparecimento_em,quitacao_status,quitacao_em,updated_at,datas(data)")
    .in("cliente_id", clienteIds)
    .eq("status", "cancelado")
    .or("comparecimento_status.eq.nao_compareceu,quitacao_status.eq.nao_realizada")
    .order("updated_at", { ascending: false })), "Retornos de termos");
  const mapa = new Map<string, RetornoTermos>();
  for (const a of data) {
    if (mapa.has(a.cliente_id)) continue;
    const ausencia = a.comparecimento_status === "nao_compareceu";
    mapa.set(a.cliente_id, {
      agendamentoId: a.id,
      motivo: ausencia ? "ausencia" : "sem_quitacao",
      em: String((ausencia ? a.comparecimento_em : a.quitacao_em) ?? a.updated_at ?? ""),
      dataTermos: one<any>(a.datas)?.data ?? null,
    });
  }
  return mapa;
}

/** Datas futuras abertas com vaga livre (termos e cirurgia), para detectar clientes travadas por falta de data. */
async function carregarDisponibilidade(db: ReturnType<typeof createServiceSupabaseClient>, hoje: string) {
  const [termosRes, cirurgiaRes] = await Promise.all([
    lerTodasAsLinhas<any>(() => db.from("datas").select("id,data,vagas_totais,status,fechamento_manual").gte("data", hoje).eq("status", "disponivel")),
    lerTodasAsLinhas<any>(() => db.from("datas_liberacao_financeira").select("data,vagas_totais,status,fechamento_manual").gte("data", hoje).eq("status", "disponivel")),
  ]);
  const datasTermos = exigirLeituraCompleta(termosRes, "Datas de termos").filter((d) => !d.fechamento_manual && Number(d.vagas_totais) > 0);
  const datasCirurgia = exigirLeituraCompleta(cirurgiaRes, "Datas de cirurgia").filter((d) => !d.fechamento_manual && Number(d.vagas_totais) > 0);
  const [ocupTermosRes, ocupCirurgiaRes] = await Promise.all([
    datasTermos.length
      ? lerTodasAsLinhas<any>(() => db.from("agendamentos").select("data_id").in("data_id", datasTermos.map((d) => d.id)).in("status", ["confirmado", "realizado"]))
      : Promise.resolve({ data: [] as any[], error: null, truncado: false }),
    datasCirurgia.length
      ? lerTodasAsLinhas<any>(() => db.from("agendamentos").select("data_cirurgia").gte("data_cirurgia", hoje).in("status", ["confirmado", "realizado"]))
      : Promise.resolve({ data: [] as any[], error: null, truncado: false }),
  ]);
  exigirLeituraCompleta(ocupTermosRes, "Ocupação de termos");
  exigirLeituraCompleta(ocupCirurgiaRes, "Ocupação de cirurgias");
  const ocupTermos = new Map<string, number>();
  for (const a of (ocupTermosRes.data ?? []) as any[]) ocupTermos.set(a.data_id, (ocupTermos.get(a.data_id) ?? 0) + 1);
  const ocupCirurgia = new Map<string, number>();
  for (const a of (ocupCirurgiaRes.data ?? []) as any[]) ocupCirurgia.set(String(a.data_cirurgia).slice(0, 10), (ocupCirurgia.get(String(a.data_cirurgia).slice(0, 10)) ?? 0) + 1);
  const resumir = (lista: { data: string; livres: number }[]) => {
    const comVaga = lista.filter((d) => d.livres > 0).sort((a, b) => a.data.localeCompare(b.data));
    return { datas: comVaga.length, vagas: comVaga.reduce((s, d) => s + d.livres, 0), proxima: comVaga[0]?.data ?? null };
  };
  return {
    termos: resumir(datasTermos.map((d) => ({ data: String(d.data), livres: Number(d.vagas_totais) - (ocupTermos.get(d.id) ?? 0) }))),
    cirurgia: resumir(datasCirurgia.map((d) => ({ data: String(d.data), livres: Number(d.vagas_totais) - (ocupCirurgia.get(String(d.data)) ?? 0) }))),
  };
}

async function clienteCentral(env: Env, clienteId: string) {
  const db = createServiceSupabaseClient(env);
  const { data: cliente, error: erroCliente } = await db.from("clientes")
    .select("id,nome_completo,cpf,data_nascimento,data_fechamento_contrato,procedimento,valor_contrato,quantidade_parcelas,status_revisao_financeira,financeiro_confirmado_em,data_atingiu_percentual,liberacao_financeira_solicitada_em,custeio_confirmado_em,status_cirurgia,updated_at")
    .eq("id", clienteId)
    .maybeSingle();
  if (erroCliente) return json({ erro: publicError(erroCliente) }, 500);
  if (!cliente) return json({ erro: "Cliente não encontrada." }, 404);

  const [{ data: agendamentos }, { data: boletos }, { data: solicitacao }] = await Promise.all([
    db.from("agendamentos")
      .select("id,status,horario_termos,termos_assinados_em,termos_responsavel,comparecimento_status,comparecimento_em,quitacao_status,quitacao_em,previsao_cirurgia,previsao_cirurgia_confirmada_em,agenda_cirurgica_liberada_em,agenda_cirurgica_liberada_manualmente,agenda_cirurgica_prazo_ajuste_dias,data_cirurgia,horario_cirurgia,cirurgia_escolhida_em,valor_contrato,pagamento_cirurgia_confirmado_em,processo_concluido_em,created_at,datas(data)")
      .eq("cliente_id", clienteId)
      .in("status", ["confirmado", "realizado"])
      .order("created_at", { ascending: false })
      .limit(1),
    db.from("boletos").select("status,data_vencimento").eq("cliente_id", clienteId),
    db.from("solicitacoes_liberacao_financeira").select("id,status,forma_custeio,saldo_restante,created_at,updated_at").eq("cliente_id", clienteId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const agendamento: any = (agendamentos ?? [])[0] ?? null;
  // Permite retomar, pelo drawer, a decisão sobre quem reagenda após ausência.
  const retornoTermos = !agendamento
    ? (await carregarRetornos(db, [clienteId]).catch(() => new Map<string, RetornoTermos>())).get(clienteId) ?? null
    : null;
  const dataTermos = agendamento ? one(agendamento.datas)?.data ?? null : null;
  const total = (boletos ?? []).length || cliente.quantidade_parcelas || 0;
  const pagas = (boletos ?? []).filter((b: any) => b.status === "pago").length;
  const proximaParcela = (boletos ?? []).filter((b: any) => b.status !== "pago" && b.data_vencimento).map((b: any) => b.data_vencimento as string).sort()[0] ?? null;
  const minimo = requiredPaid(total || 12);

  const appAccess = getAppAccessRequirements({
    name: cliente.nome_completo,
    cpf: cliente.cpf,
    birthDate: cliente.data_nascimento,
    closingDate: cliente.data_fechamento_contrato,
    installmentCount: total,
    procedure: cliente.procedimento,
  }, undefined, opcoesAcessoApp());

  const etapaCalculada = etapaCentral({
    processoConcluidoEm: agendamento?.processo_concluido_em,
    dataCirurgia: agendamento?.data_cirurgia,
    dataTermos,
    liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em,
  }, agoraSaoPaulo().data);
  const direcaoSalva = await carregarEtapaOperacional(db, clienteId);
  const fluxoEfetivo = direcaoSalva?.fluxo
    ? resolverProgressao(direcaoSalva.fluxo,direcaoSalva.em,{
      parcelasPagas:pagas,parcelasIniciais:Number(direcaoSalva.marcoInicial??pagas),parcelasNecessarias:minimo,
      solicitacaoEm:cliente.liberacao_financeira_solicitada_em,
      revisaoStatus:cliente.status_revisao_financeira,revisaoAtualizadaEm:cliente.updated_at,
      custeioAtualizadoEm:solicitacao?.updated_at,custeioStatus:solicitacao?.status,
      termosCriadosEm:agendamento?.created_at,
      assinaturaEm:agendamento?.comparecimento_em??agendamento?.termos_assinados_em,
      quitacaoEm:agendamento?.quitacao_em,
      liberacaoCirurgicaEm:agendamento?.agenda_cirurgica_liberada_em,
      cirurgiaEscolhidaEm:agendamento?.cirurgia_escolhida_em,
      conclusaoEm:agendamento?.processo_concluido_em,
      agendaTermosLiberada:cliente.status_revisao_financeira==="aprovada"&&Boolean(solicitacao?.id),
    }) : null;
  const etapaOperacional = direcaoSalva && fluxoEfetivo
    ? {...direcaoSalva,fluxo:fluxoEfetivo,etapa:obterFluxo(fluxoEfetivo).etapa}
    : null;
  const estagio = etapaCalculada === "concluido" ? "concluido" : etapaOperacional?.etapa ?? etapaCalculada;

  return json({
    estagio,
    etapaCalculada,
    cartao: {
      id: cliente.id,
      etapaOperacional,
      etapaCalculada,
      nome: cliente.nome_completo,
      cpf: cliente.cpf,
      procedimento: cliente.procedimento,
      liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em ?? null,
      cartaDeCredito: Number(agendamento?.valor_contrato ?? cliente.valor_contrato ?? 0),
      totalParcelas: total,
      parcelasPagas: pagas,
      parcelasFaltantes: Math.max(0, minimo - pagas),
      agendamentoId: agendamento?.id ?? null,
      retornoTermos,
      dataTermos,
      horarioTermos: agendamento?.horario_termos ? String(agendamento.horario_termos).slice(0, 5) : null,
      termosResponsavel: agendamento?.termos_responsavel ?? null,
      comparecimentoStatus: agendamento?.comparecimento_status ?? "pendente",
      quitacaoStatus: agendamento?.quitacao_status ?? "pendente",
      previsaoCirurgia: agendamento?.previsao_cirurgia ?? null,
      previsaoConfirmadaEm: agendamento?.previsao_cirurgia_confirmada_em ?? null,
      agendaCirurgicaLiberadaEm: agendamento?.agenda_cirurgica_liberada_em ?? null,
      dataCirurgia: agendamento?.data_cirurgia ?? null,
      pagamentoCirurgiaConfirmadoEm: agendamento?.pagamento_cirurgia_confirmado_em ?? null,
      prazoCirurgico: agendamento ? prazoCirurgico(agendamento.comparecimento_em, agendamento.quitacao_em, agendamento.agenda_cirurgica_prazo_ajuste_dias ?? 0) : null,
      ...camposLeitura(cliente, agendamento, proximaParcela, solicitacao ?? null, total),
    },
  });
}

// ----------------------------------------------------------------------------
// Ajuste administrativo de etapa: operação explícita, auditável e reversível.
// Não altera dados contratuais nem confirma marcos do processo.
// ----------------------------------------------------------------------------
async function consultarOpcoesEtapa(env: Env, clienteId: string) {
  const db = createServiceSupabaseClient(env);
  const [clienteRes, boletosRes, agRes, solicitacaoRes, liberaRes] = await Promise.all([
    db.from("clientes").select("id,valor_contrato,quantidade_parcelas,liberacao_financeira_solicitada_em,status_revisao_financeira,financeiro_saldo_restante,financeiro_taxa_cartao,financeiro_formas_custeio").eq("id", clienteId).maybeSingle(),
    db.from("boletos").select("id,status").eq("cliente_id", clienteId),
    db.from("agendamentos").select("id,status,comparecimento_status,quitacao_status,termos_assinados_em,agenda_cirurgica_liberada_em,data_cirurgia,processo_concluido_em,previsao_cirurgia,previsao_cirurgia_confirmada_em,created_at,datas(data)")
      .eq("cliente_id", clienteId).in("status", ["confirmado","realizado"]).order("created_at", { ascending: false }),
    db.from("solicitacoes_liberacao_financeira").select("id,status,forma_custeio").eq("cliente_id",clienteId).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    db.rpc("agenda_liberada", {p_cliente_id:clienteId}),
  ]);
  if (clienteRes.error || boletosRes.error || agRes.error || solicitacaoRes.error || liberaRes.error)
    throw new Error("Não foi possível verificar os requisitos reais do processo.");
  const cliente = clienteRes.data;
  if(!cliente) throw new Error("Cliente não encontrada.");
  const ag = (agRes.data ?? []).find((a:any)=>a.status==="confirmado") ??
    (agRes.data ?? []).find((a:any)=>a.status==="realizado") ?? null;
  const parcelasPagas = (boletosRes.data??[]).filter((a:any)=>a.status==="pago").length;
  const parcelasNecessarias = requiredPaid((boletosRes.data??[]).length || cliente.quantidade_parcelas || 12);
  const x: FluxoContexto = {
    parcelasPagas, parcelasNecessarias,
    solicitacaoFinanceira:Boolean(cliente.liberacao_financeira_solicitada_em),
    statusRevisaoFinanceira:cliente.status_revisao_financeira ?? null,
    custeioEscolhido:Boolean(solicitacaoRes.data?.id && ["pendente","em_analise","aprovada"].includes(solicitacaoRes.data.status)),
    custeioStatus:solicitacaoRes.data?.status ?? null,
    agendaTermosLiberada: liberaRes.data===true,
    termosAtivos: ag?.status==="confirmado",
    assinaturaConfirmada: Boolean(ag?.termos_assinados_em || ag?.comparecimento_status==="compareceu"),
    quitacaoConfirmada: ag?.quitacao_status==="paga",
    agendaCirurgicaLiberada:Boolean(ag?.agenda_cirurgica_liberada_em),
    cirurgiaAgendada:Boolean(ag?.data_cirurgia),
  };
  const marcos = {
    solicitacaoFinanceira:x.solicitacaoFinanceira,
    parcelasPagas,
    statusRevisaoFinanceira:cliente.status_revisao_financeira??null,
    custeioId:solicitacaoRes.data?.id??null,
    agendamentoId:ag?.id??null,
    assinaturaConfirmada:x.assinaturaConfirmada,
    quitacaoConfirmada:x.quitacaoConfirmada,
    agendaCirurgicaLiberada:x.agendaCirurgicaLiberada,
    cirurgiaAgendada:x.cirurgiaAgendada,
    cirurgiaData:ag?.data_cirurgia??null,
  };
  const etapaCalculada = etapaCentral({
    processoConcluidoEm:ag?.processo_concluido_em,
    dataCirurgia:ag?.data_cirurgia,
    dataTermos:one(ag?.datas)?.data,
    liberacaoFinanceiraSolicitadaEm:cliente.liberacao_financeira_solicitada_em,
  },agoraSaoPaulo().data);
  return {
    x, marcos, etapaCalculada,
    requisitos: {
      ...x,
      agendamentoId: ag?.id ?? null,
      clienteId,
      cartaDeCredito: Number(cliente.valor_contrato ?? 0),
      saldoRestante: cliente.financeiro_saldo_restante ?? null,
      taxaCartao: cliente.financeiro_taxa_cartao ?? null,
      formasCusteio: Array.isArray(cliente.financeiro_formas_custeio) ? cliente.financeiro_formas_custeio : [],
      formaCusteioEscolhida: solicitacaoRes.data?.forma_custeio ?? null,
      previsaoCirurgia: ag?.previsao_cirurgia ?? null,
      previsaoConfirmada: Boolean(ag?.previsao_cirurgia_confirmada_em),
      dataTermos: one(ag?.datas)?.data ?? null,
      dataCirurgia: ag?.data_cirurgia ?? null,
    },
    opcoes:FLUXOS_REAIS.map((f)=>({
      ...f, bloqueio:disponibilidadeFluxo(f.id,x),
    })),
  };
}

async function direcionarEtapaCliente(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const clienteId = typeof body.clienteId === "string" ? body.clienteId : "";
  const operacao = body.operacao;
  const motivo = typeof body.motivo === "string" ? body.motivo.trim() : "";
  const etapa = body.etapa;
  const fluxo = body.fluxo;
  const exibicaoAgenda = body.exibicaoAgenda === "mostrar" || body.exibicaoAgenda === "ocultar" ? body.exibicaoAgenda : "auto";
  if (!/^[0-9a-fA-F-]{36}$/.test(clienteId)) return json({ erro: "Cliente inválida." }, 400);
  if (operacao !== "direcionar" && operacao !== "restaurar") return json({ erro: "Escolha uma operação válida." }, 400);
  if (operacao === "direcionar" && (!etapaOperacionalValida(etapa) || !fluxoValido(fluxo) || obterFluxo(fluxo).etapa !== etapa)) return json({ erro: "Selecione uma etapa e um fluxo real correspondente." }, 400);
  if (motivo.length < 15 || motivo.length > 500) return json({ erro: "Descreva o motivo da alteração (15 a 500 caracteres)." }, 400);

  const db = createServiceSupabaseClient(env);
  const { data: cliente, error: errCliente } = await db.from("clientes")
    .select("id,ativo,liberacao_financeira_solicitada_em")
    .eq("id", clienteId).maybeSingle();
  if (errCliente) return json({ erro: "Não foi possível consultar a cliente." }, 503);
  if (!cliente) return json({ erro: "Cliente não encontrada." }, 404);
  const { data: agendamentos, error: errAgenda } = await db.from("agendamentos")
    .select("id,created_at,processo_concluido_em,data_cirurgia,datas(data)")
    .eq("cliente_id", clienteId).in("status", ["confirmado","realizado"])
    .order("created_at", { ascending: false }).limit(1);
  if (errAgenda) return json({ erro: "Não foi possível consultar o processo." }, 503);
  const ag = agendamentos?.[0];
  const etapaCalculada = etapaCentral({
    processoConcluidoEm: ag?.processo_concluido_em,
    dataCirurgia: ag?.data_cirurgia,
    dataTermos: one(ag?.datas)?.data,
    liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em,
  }, agoraSaoPaulo().data);
  if (etapaCalculada === "concluido") return json({
    erro: "O processo já foi concluído. Para reabrir o contrato é necessária uma tratativa específica, não apenas mudar a etapa."
  }, 409);

  let dadosFluxo: Awaited<ReturnType<typeof consultarOpcoesEtapa>> | null = null;
  try { dadosFluxo = await consultarOpcoesEtapa(env,clienteId); }
  catch { return json({ erro: "Não foi possível validar as condições reais do fluxo." },503); }
  if (operacao === "direcionar" && fluxoValido(fluxo)) {
    const bloqueio = disponibilidadeFluxo(fluxo,dadosFluxo.x);
    if(bloqueio) return json({ erro: bloqueio+" Atualize o processo original antes de escolher esta opção." },409);
  }

  const atual = await carregarEtapaOperacional(db, clienteId);
  const esperado = body.registroAnteriorId;
  if (esperado !== undefined && esperado !== (atual?.registroId ?? null))
    return json({ erro: "A etapa foi alterada por outra pessoa. Atualize o cadastro antes de confirmar." }, 409);
  if (operacao === "direcionar" && atual?.etapa === etapa && atual?.fluxo === fluxo && (atual?.exibicaoAgenda ?? "auto") === exibicaoAgenda)
    return json({ erro: "Esta já é a etapa e o fluxo definidos para a cliente." }, 409);
  if (operacao === "restaurar" && !atual)
    return json({ erro: "A cliente já segue a etapa calculada automaticamente." }, 409);

  const { data: registro, error: erroRegistro } = await registrarEtapaOperacional(db, clienteId, usuario, {
    operacao, etapa: operacao === "direcionar" ? String(etapa) : null,
    fluxo:operacao === "direcionar" && fluxoValido(fluxo) ? fluxo : null,
    exibicaoAgenda:operacao === "restaurar" ? "auto" : exibicaoAgenda,
    marcoInicial:operacao === "direcionar" && fluxoValido(fluxo) ? proximoMarcoDoFluxo(fluxo,dadosFluxo.marcos) : null,
    anterior: atual?.etapa ?? etapaCalculada, etapaCalculada, motivo,
  });
  if (erroRegistro || !registro) {
    console.error("Falha no registro do direcionamento operacional:", erroRegistro);
    return json({ erro: "Não foi possível registrar a alteração. Nenhuma etapa foi modificada." }, 503);
  }
  return json({ ok: true, etapa: operacao === "direcionar" ? etapa : etapaCalculada, registroId: registro.id });
}

// Certifica assinatura já ocorrida, somente com referência documental e
// a nova RPC 152 (validada antes em QA). Não registra quitação financeira.
async function certificarAssinaturaHistorica(request:Request,env:Env,usuario:string){
  const body=await parseBody(request);
  const clienteId=typeof body.clienteId==="string"?body.clienteId:"";
  const data=typeof body.assinaturaEm==="string"?body.assinaturaEm:"";
  const horario=typeof body.horario==="string"?body.horario:"";
  const previsao=typeof body.previsao==="string"?body.previsao:"";
  const referencia=typeof body.referencia==="string"?body.referencia.trim():"";
  if(!/^[0-9a-fA-F-]{36}$/.test(clienteId)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(data)
    ||!/^\\d{4}-\\d{2}-\\d{2}$/.test(previsao)
    ||!["09:00","09:30","10:00","10:30","11:00","11:30","12:00","12:30"].includes(horario))
    return json({erro:"Informe cliente, data real dos termos, horário e previsão válidos."},400);
  const hoje=agoraSaoPaulo().data;
  if(data>hoje||previsao<hoje||previsao<data)
    return json({erro:"Assinatura histórica deve ter ocorrido até hoje; previsão cirúrgica não pode ser anterior à data atual."},400);
  if(referencia.length<12||referencia.length>300)
    return json({erro:"Informe a referência verificável do documento assinado (12 a 300 caracteres)."},400);
  const db=createServiceSupabaseClient(env);
  const {data:id,error}=await db.rpc("agenda_registrar_assinatura_historica",{
    p_cliente_id:clienteId,p_data:data,p_horario:horario,p_previsao:previsao,
    p_referencia:referencia,p_usuario:usuario,
  });
  if(error){
    const m=String(error.message??"");
    if(error.code==="PGRST202"||/agenda_registrar_assinatura_historica/.test(m)&&/schema cache|not found/.test(m))
      return json({erro:"O serviço de registro histórico não está disponível neste ambiente. Entre em contato com o suporte."},503);
    if(/ASSINATURA_JA_CONFIRMADA/.test(m))return json({erro:"Assinatura já confirmada. Revise o histórico antes de alterar."},409);
    if(/AGENDAMENTO_EXISTENTE_EM_OUTRA_DATA/.test(m))return json({erro:"Há agendamento registrado em outra data. Revise ou reagende o compromisso antes de lançar o histórico."},409);
    if(/HORARIO_HISTORICO_(DIVERGENTE|OCUPADO)/.test(m))
      return json({erro:"O horário informado diverge da reserva real ou já existe outra assinatura nesse horário. Confira o histórico."},409);
    if(/LEVANTAMENTO_NAO_CONCLUIDO|FORMA_QUITACAO_NAO_ESCOLHIDA/.test(m))
      return json({erro:"Conclua o levantamento e a escolha do custeio primeiro."},409);
    console.error("Falha na certificação histórica:",error);
    return json({erro:"Não foi possível certificar a assinatura. Confira data, previsão e teto mensal."},409);
  }
  return json({ok:true,agendamentoId:id,quitacaoConfirmada:false});
}

// Registra a escolha do custeio pela equipe no MESMO cadastro usado pelo
// formulário da cliente. Nunca marca saldo como pago. A quitação exige RPC
// específica do financeiro, que concilia parcelas e preserva auditoria.
async function escolherCusteioPelaEquipe(request: Request,env: Env,usuario:string) {
  const body=await parseBody(request);
  const clienteId=typeof body.clienteId==="string"?body.clienteId:"";
  const forma=typeof body.formaCusteio==="string"?body.formaCusteio:"";
  const referencia=typeof body.referencia==="string"?body.referencia.trim():"";
  if(!/^[0-9a-fA-F-]{36}$/.test(clienteId)) return json({erro:"Cliente inválida."},400);
  if(!["cartao","pix","cheques","boleto_100"].includes(forma)) return json({erro:"Escolha uma forma de quitação válida."},400);
  if(referencia.length<8||referencia.length>250) return json({erro:"Informe uma referência verificável da escolha (8 a 250 caracteres)."},400);
  const db=createServiceSupabaseClient(env);
  const {data:cliente,error:erroCliente}=await db.from("clientes")
    .select("id,status_revisao_financeira,financeiro_saldo_restante,financeiro_taxa_cartao,financeiro_formas_custeio")
    .eq("id",clienteId).maybeSingle();
  if(erroCliente||!cliente)return json({erro:"Não foi possível consultar a situação financeira."},503);
  if(cliente.status_revisao_financeira!=="aprovada"||cliente.financeiro_saldo_restante==null)
    return json({erro:"Conclua primeiro o levantamento financeiro com saldo e formas permitidas."},409);
  const permitidas=Array.isArray(cliente.financeiro_formas_custeio)?cliente.financeiro_formas_custeio:[];
  if(!permitidas.includes(forma)) return json({erro:"Esta forma não foi autorizada no levantamento."},409);
  const {data:existente,error:erroExistente}=await db.from("solicitacoes_liberacao_financeira")
    .select("id,forma_custeio,status").eq("cliente_id",clienteId)
    .in("status",["pendente","em_analise","aprovada"])
    .order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(erroExistente)return json({erro:"Não foi possível verificar escolhas anteriores."},503);
  if(existente)return existente.forma_custeio===forma
    ? json({ok:true,id:existente.id,jaRegistrada:true})
    : json({erro:"Já existe uma escolha de custeio vigente. Revise-a no financeiro antes de substituí-la."},409);
  const saldo=Math.round(Number(cliente.financeiro_saldo_restante)*100)/100;
  if(!Number.isFinite(saldo)||saldo<0)return json({erro:"Saldo financeiro inválido. Revise o levantamento."},409);
  const taxa=forma==="cartao"?Number(cliente.financeiro_taxa_cartao??5.4):0;
  if(!Number.isFinite(taxa)||taxa<0||taxa>100)return json({erro:"Taxa de cartão inválida."},409);
  const total=Math.round(saldo*(1+taxa/100)*100)/100;
  const observacao="Forma de quitação informada à equipe. Referência: "+referencia+". Pagamento ainda depende de confirmação financeira.";
  const {data:registro,error}=await db.from("solicitacoes_liberacao_financeira").insert({
    cliente_id:clienteId,forma_custeio:forma,saldo_restante:saldo,taxa_cartao:taxa,
    total_com_taxa:total,status:"aprovada",observacao,
  }).select("id").single();
  if(error||!registro){console.error("Falha na escolha de custeio pela equipe:",error);return json({erro:"Não foi possível registrar a forma de quitação."},503);}
  const {error:erroLog}=await db.from("logs_alteracoes").insert({
    usuario,acao:"admin_registrou_forma_custeio",entidade:"solicitacoes_liberacao_financeira",
    entidade_id:registro.id,detalhes:{cliente_id:clienteId,forma_custeio:forma,referencia,
      saldo_restante:saldo,taxa_cartao:taxa,quitacao_confirmada:false,origem:"assistente_jornada"},
  });
  if(erroLog)console.error("Custeio gravado; log complementar falhou:",erroLog);
  return json({ok:true,id:registro.id,quitacaoConfirmada:false});
}

// Somente ações reais: cada operação chama RPCs existentes, com todas as
// verificações de elegibilidade/capacidade no banco. Nunca "confirma" etapas
// pela simples movimentação visual.
async function registrarSolicitacaoPelaEquipe(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const id = typeof body.clienteId === "string" ? body.clienteId : "";
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) return json({ erro: "Cliente inválida." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data: anterior, error: erroConsulta } = await db.from("clientes")
    .select("liberacao_financeira_solicitada_em").eq("id",id).maybeSingle();
  if (erroConsulta || !anterior) return json({ erro: "Não foi possível consultar a cliente." }, 503);
  if (anterior.liberacao_financeira_solicitada_em) return json({ erro: "A solicitação já foi registrada." },409);
  // RPC original confere percentual mínimo e realiza a gravação idempotente.
  const { error } = await db.rpc("cliente_solicitar_liberacao_financeira",{p_cliente_id:id});
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  const { error: erroLog } = await db.from("logs_alteracoes").insert({
    usuario, acao:"admin_solicitou_liberacao_financeira",entidade:"clientes",
    entidade_id:id,detalhes:{origem:"assistente_jornada",confirmacao_explicita:true},
  });
  if (erroLog) console.error("Solicitação registrada; auditoria administrativa complementar falhou:",erroLog);
  return json({ok:true});
}

async function agendarTermosPelaEquipe(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const clienteId = typeof body.clienteId === "string" ? body.clienteId : "";
  const dataId = typeof body.dataId === "string" ? body.dataId : "";
  const horario = typeof body.horario === "string" ? body.horario : "";
  if (!/^[0-9a-fA-F-]{36}$/.test(clienteId) || !/^[0-9a-fA-F-]{36}$/.test(dataId)
    || !["09:00","09:30","10:00","10:30","11:00","11:30","12:00","12:30"].includes(horario))
    return json({erro:"Selecione data e horário válidos para a assinatura."},400);
  const db = createServiceSupabaseClient(env);
  const requisitos = await consultarOpcoesEtapa(env,clienteId);
  const motivo = disponibilidadeFluxo("data",requisitos.x);
  if(motivo) return json({erro:motivo},409);
  if (requisitos.requisitos.saldoRestante === null) return json({erro:"Saldo financeiro não conferido."},409);
  const { data: agendamentoId, error } = await db.rpc("agendar_data",{
    p_cliente_id:clienteId,p_data_id:dataId,p_horario_termos:horario,
    p_valor_contrato:requisitos.requisitos.cartaDeCredito,
  });
  if(error) return erroPadrao(error,{
    ...ERROS_CIRURGIA,
    HORARIO_ESGOTADO:"Horário ocupado. Escolha outro.",
    HORARIO_NAO_LIBERADO:"Horário não liberado pela agenda.",
    DATA_INDISPONIVEL:"Data indisponível.",
    CLIENTE_JA_AGENDADA:"A cliente já possui assinatura agendada.",
  });
  const {error:erroLog}=await db.from("logs_alteracoes").insert({
    usuario,acao:"admin_agendou_termos",entidade:"agendamentos",entidade_id:agendamentoId,
    detalhes:{cliente_id:clienteId,data_id:dataId,horario,origem:"assistente_jornada"},
  });
  if(erroLog) console.error("Agendamento efetivado; falhou auditoria complementar:",erroLog);
  return json({ok:true,agendamentoId});
}

// ----------------------------------------------------------------------------
// Aba Termos: calendário do mês + próximas assinaturas.
// ----------------------------------------------------------------------------
async function agendaTermos(url: URL, env: Env) {
  const db = createServiceSupabaseClient(env);
  const ano = Number(url.searchParams.get("ano")) || Number(agoraSaoPaulo().data.slice(0, 4));
  const mes = Number(url.searchParams.get("mes")) || Number(agoraSaoPaulo().data.slice(5, 7));
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const proximo = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;

  const [consultaDatas, consultaAgendamentos] = await Promise.all([
    db.from("datas").select("id,data,vagas_totais,status,fechamento_manual,horarios_liberados").gte("data", inicio).lt("data", proximo).order("data", { ascending: true }),
    // Todas as reservas confirmadas/realizadas (o histórico só cresce): paginado.
    lerTodasAsLinhas<any>(() => db.from("agendamentos")
      .select("id,cliente_id,data_id,horario_termos,termos_responsavel,status,clientes(nome_completo,cpf,procedimento),datas!inner(data)")
      .in("status", ["confirmado", "realizado"])
      .gte("datas.data", "2000-01-01")),
  ]);
  // Compatibilidade somente de LEITURA: a migration de horários deve ser
  // aplicada antes de liberar/alterar slots. Não esconder o calendário todo
  // quando uma coluna nova ainda não existe no banco conectado.
  const configuracaoHorariosPendente = Boolean(
    consultaDatas.error &&
    (consultaDatas.error.code === "42703" || /horarios_liberados/i.test(consultaDatas.error.message ?? ""))
  );
  const respostaDatas = configuracaoHorariosPendente
    ? await db.from("datas").select("id,data,vagas_totais,status,fechamento_manual")
        .gte("data", inicio).lt("data", proximo).order("data", { ascending: true })
    : consultaDatas;
  const { data: datas, error: erroDatas } = respostaDatas;
  const { data: agendamentos, error: erroAgendamentos } = consultaAgendamentos;
  if (erroDatas) return json({ erro: "Não foi possível consultar as datas da Agenda de Termos. Tente novamente." }, 503);
  if (erroAgendamentos) return json({ erro: "Não foi possível consultar as reservas da Agenda de Termos. Tente novamente." }, 503);
  if (consultaAgendamentos.truncado) return json({ erro: MENSAGEM_LEITURA_TRUNCADA }, 503);

  const porData = new Map<string, any[]>();
  for (const a of agendamentos ?? []) {
    const dataId = (a as any).data_id as string;
    const lista = porData.get(dataId) ?? [];
    lista.push(a);
    porData.set(dataId, lista);
  }

  const calendario = (datas ?? []).map((d: any) => ({
    id: d.id,
    data: d.data,
    vagasTotais: d.vagas_totais,
    status: d.fechamento_manual ? "bloqueado" : d.status,
    vagasOcupadas: (porData.get(d.id) ?? []).length,
    horariosLiberados: Array.isArray(d.horarios_liberados) ? d.horarios_liberados : [],
    horariosOcupados: (porData.get(d.id) ?? []).reduce((acc: Record<string, number>, a: any) => {
      const hora = String(a.horario_termos ?? "").slice(0, 5);
      acc[hora] = (acc[hora] ?? 0) + 1;
      return acc;
    }, {}),
  }));

  const proximasAssinaturas = (agendamentos ?? [])
    .filter((a: any) => a.status === "confirmado")
    .map((a: any) => {
      const cliente = one(a.clientes);
      const dataAgendada = one(a.datas)?.data ?? null;
      return {
        agendamentoId: a.id,
        clienteId: a.cliente_id,
        nome: cliente?.nome_completo ?? "Cliente",
        cpf: cliente?.cpf ?? null,
        procedimento: cliente?.procedimento ?? null,
        data: dataAgendada,
        horario: a.horario_termos ? String(a.horario_termos).slice(0, 5) : null,
        responsavel: a.termos_responsavel ?? null,
      };
    })
    .filter((item: any) => item.data)
    .sort((a: any, b: any) => `${a.data} ${a.horario ?? ""}`.localeCompare(`${b.data} ${b.horario ?? ""}`));

  return json({ ano, mes, calendario, proximasAssinaturas, configuracaoHorariosPendente });
}

// ----------------------------------------------------------------------------
// Aba Cirurgia: calendário do mês + mapa cirúrgico.
// ----------------------------------------------------------------------------
async function agendaCirurgia(url: URL, env: Env) {
  const db = createServiceSupabaseClient(env);
  const ano = Number(url.searchParams.get("ano")) || Number(agoraSaoPaulo().data.slice(0, 4));
  const mes = Number(url.searchParams.get("mes")) || Number(agoraSaoPaulo().data.slice(5, 7));
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const proximo = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;

  const [{ data: datas, error: erroDatas }, { data: agendamentos, error: erroAgendamentos }, { data: comprometido, error: erroComprometido }] = await Promise.all([
    db.from("datas_liberacao_financeira").select("id,data,vagas_totais,status,fechamento_manual").gte("data", inicio).lt("data", proximo).order("data", { ascending: true }),
    db.from("agendamentos")
      .select("id,cliente_id,data_cirurgia,horario_cirurgia,valor_contrato,pagamento_cirurgia_confirmado_em,processo_concluido_em,clientes(nome_completo,procedimento,custeio_confirmado_em)")
      .in("status", ["confirmado", "realizado"])
      .gte("data_cirurgia", inicio)
      .lt("data_cirurgia", proximo)
      .order("data_cirurgia", { ascending: true }),
    db.rpc("agenda_comprometimento_mes", { p_mes: inicio, p_excluir_cliente: null }),
  ]);
  if (erroDatas) return json({ erro: publicError(erroDatas) }, 500);
  if (erroAgendamentos) return json({ erro: publicError(erroAgendamentos) }, 500);
  if (erroComprometido) return json({ erro: publicError(erroComprometido) }, 500);

  const porData = new Map<string, number>();
  for (const a of agendamentos ?? []) {
    const data = (a as any).data_cirurgia as string;
    porData.set(data, (porData.get(data) ?? 0) + 1);
  }
  const calendario = (datas ?? []).map((d: any) => ({
    id: d.id,
    data: d.data,
    vagasTotais: d.vagas_totais,
    status: d.fechamento_manual ? "bloqueado" : d.status,
    vagasOcupadas: porData.get(d.data) ?? 0,
  }));

  const mapaCirurgico = (agendamentos ?? []).map((a: any) => {
    const cliente = one(a.clientes);
    return {
      agendamentoId: a.id,
      clienteId: a.cliente_id,
      nome: cliente?.nome_completo ?? "Cliente",
      procedimento: cliente?.procedimento ?? null,
      data: a.data_cirurgia,
      horario: a.horario_cirurgia ? String(a.horario_cirurgia).slice(0, 5) : null,
      cartaDeCredito: Number(a.valor_contrato ?? 0),
      quitada: Boolean(cliente?.custeio_confirmado_em),
      processoConcluido: Boolean(a.processo_concluido_em),
      pagamentoConfirmadoEm: a.pagamento_cirurgia_confirmado_em ?? null,
    };
  });

  return json({ ano, mes, calendario, mapaCirurgico, tetoMensal: regrasOperacionais().tetoMensalOperacional, comprometidoMensal: Number(comprometido ?? 0) });
}

// ----------------------------------------------------------------------------
// Ações administrativas (todas via RPC — a regra vive no banco).
// ----------------------------------------------------------------------------
async function rpcAction(env: Env, usuario: string, fn: string, args: Record<string, unknown>) {
  const db = createServiceSupabaseClient(env);
  return db.rpc(fn, { ...args, p_usuario: usuario });
}

async function definirResponsavelTermos(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  const responsavel = typeof body.responsavel === "string" ? body.responsavel.trim() : "";
  if (!agendamentoId || !responsavel) return json({ erro: "Informe o agendamento e o nome do responsável." }, 400);
  const { error } = await rpcAction(env, usuario, "agenda_definir_responsavel_termos", { p_agendamento_id: agendamentoId, p_responsavel: responsavel });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true });
}

async function liberarTermosParaNovaEscolha(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data: original, error: erroOriginal } = await db.from("agendamentos")
    .select("id,cliente_id,status,comparecimento_status,quitacao_status")
    .eq("id", agendamentoId).maybeSingle();
  if (erroOriginal) return json({ erro: "Não foi possível consultar o agendamento." }, 503);
  if (!original) return json({ erro: "Agendamento não encontrado." }, 404);
  if (original.status === "cancelado" &&
      (original.comparecimento_status === "nao_compareceu" || original.quitacao_status === "nao_realizada")) {
    const { data: outro } = await db.from("agendamentos").select("id").eq("cliente_id", original.cliente_id)
      .in("status", ["confirmado", "realizado"]).limit(1).maybeSingle();
    if (outro) return json({ erro: "Já existe um agendamento posterior. Atualize a agenda." }, 409);
    const { data: existente } = await db.from("logs_alteracoes").select("id")
      .eq("entidade", "agendamentos").eq("entidade_id", agendamentoId)
      .eq("acao", "liberou_termos_para_nova_escolha").limit(1).maybeSingle();
    if (!existente) {
      const { error: erroLog } = await db.from("logs_alteracoes").insert({
        usuario, acao: "liberou_termos_para_nova_escolha",
        entidade: "agendamentos", entidade_id: agendamentoId,
        detalhes: { cliente_id: original.cliente_id, motivo: original.comparecimento_status === "nao_compareceu" ? "ausencia" : "sem_quitacao", origem: "decisao_admin" },
      });
      if (erroLog) return json({ erro: "Não foi possível registrar a autorização para reagendamento." }, 503);
    }
    return json({ ok: true, escolhaLiberada: true });
  }
  if (original.status !== "confirmado") return json({ erro: "Este agendamento não permite nova escolha." }, 409);
  const { error } = await rpcAction(env, usuario, "agenda_liberar_termos_para_nova_escolha", { p_agendamento_id: agendamentoId });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true, escolhaLiberada: true });
}

async function reagendarTermosAgora(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoAtualId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  const novaDataId = typeof body.novaDataId === "string" ? body.novaDataId : "";
  const horario = typeof body.horario === "string" ? body.horario : "";
  if (!agendamentoAtualId || !novaDataId || !horario) return json({ erro: "Informe agendamento, nova data e horário." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data: original, error: erroOriginal } = await db.from("agendamentos")
    .select("id,cliente_id,status,comparecimento_status,quitacao_status,valor_contrato,termos_responsavel")
    .eq("id", agendamentoAtualId).maybeSingle();
  if (erroOriginal) return json({ erro: "Não foi possível consultar o agendamento." }, 503);
  if (!original) return json({ erro: "Agendamento não encontrado." }, 404);
  const canceladoPorPendencia = original.status === "cancelado" &&
    (original.comparecimento_status === "nao_compareceu" || original.quitacao_status === "nao_realizada");
  if (original.status !== "confirmado" && !canceladoPorPendencia)
    return json({ erro: "Este agendamento não permite reagendamento." }, 409);

  // Na ausência, a RPC de comparecimento já cancelou a reserva. Reutilizamos
  // agendar_data, que valida capacidade/horários e cria nova reserva com lock.
  // Se ainda confirmado, a RPC existente faz o cancelamento e a nova reserva.
  const resultado = canceladoPorPendencia
    ? await db.rpc("agendar_data", {
      p_cliente_id: original.cliente_id,
      p_data_id: novaDataId,
      p_valor_contrato: original.valor_contrato,
      p_horario_termos: horario,
    })
    : await db.rpc("agenda_reagendar_termos_agora", {
      p_agendamento_atual_id: agendamentoAtualId, p_nova_data_id: novaDataId,
      p_horario_termos: horario, p_usuario: usuario,
    });
  if (resultado.error) {
    return erroPadrao(resultado.error, {
      ...ERROS_CIRURGIA,
      CLIENTE_JA_AGENDADA: "A cliente já possui um agendamento confirmado.",
      VAGAS_ESGOTADAS: "As vagas dessa data acabaram de se esgotar.",
    });
  }
  if (canceladoPorPendencia) {
    const novoId = resultado.data;
    if (original.termos_responsavel) {
      const { error: erroResponsavel } = await db.rpc("agenda_definir_responsavel_termos", {
        p_agendamento_id: novoId, p_responsavel: original.termos_responsavel, p_usuario: usuario,
      });
      if (erroResponsavel) console.error("Não foi possível herdar o responsável no reagendamento:", erroResponsavel);
    }
    const { error: erroLog } = await db.from("logs_alteracoes").insert({
      usuario, acao: "reagendou_termos", entidade: "agendamentos", entidade_id: novoId,
      detalhes: { cliente_id: original.cliente_id, agendamento_anterior_id: agendamentoAtualId, nova_data_id: novaDataId, novo_horario: horario, motivo: "decisao_admin_pos_ausencia" },
    });
    if (erroLog) {
      console.error("Nova reserva criada, mas a auditoria de reagendamento falhou:", erroLog);
      return json({ erro: "A reserva foi criada, mas a auditoria falhou. Atualize a agenda antes de tentar novamente." }, 503);
    }
  }
  return json({ ok: true, novoAgendamentoId: resultado.data });
}

async function confirmarPrevisao(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  const previsao = typeof body.previsao === "string" ? body.previsao : "";
  if (!agendamentoId || !/^\d{4}-\d{2}-\d{2}$/.test(previsao)) return json({ erro: "Informe o agendamento e uma data de previsão válida." }, 400);
  const db = createServiceSupabaseClient(env);
  const { error } = await db.rpc("agenda_confirmar_previsao", { p_agendamento_id: agendamentoId, p_previsao: previsao, p_usuario: usuario });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true });
}

async function registrarComparecimento(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  if (typeof body.compareceu !== "boolean") return json({ erro: "Informe explicitamente se a cliente compareceu." }, 400);
  const compareceu = body.compareceu;
  const db = createServiceSupabaseClient(env);
  const { error } = await db.rpc("agenda_registrar_comparecimento", { p_agendamento_id: agendamentoId, p_compareceu: compareceu, p_usuario: usuario });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true });
}

async function registrarQuitacao(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  if (typeof body.recebido !== "boolean") return json({ erro: "Informe explicitamente se a quitação foi recebida." }, 400);
  const recebido = body.recebido;
  const referencia = typeof body.referencia === "string" ? body.referencia.trim() : "";
  if (referencia && (referencia.length < 10 || referencia.length > 250))
    return json({ erro: "A referência do comprovante precisa ter de 10 a 250 caracteres." }, 400);
  const db = createServiceSupabaseClient(env);
  const idempotencyKey = `central-v46:${agendamentoId}:${Date.now()}`;
  const { error } = await db.rpc("agenda_registrar_quitacao", { p_agendamento_id: agendamentoId, p_recebido: recebido, p_usuario: usuario, p_idempotency_key: idempotencyKey });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  if (referencia) {
    const { error: auditoriaErro } = await db.from("logs_alteracoes").insert({
      usuario, acao: "admin_referencia_comprovante_quitacao",
      entidade: "agendamentos", entidade_id: agendamentoId,
      detalhes: { referencia, recebido, origem: "assistente_jornada", registro_financeiro_rpc: true },
    });
    if (auditoriaErro) {
      console.error("Quitação efetivada; referência complementar não gravada:", auditoriaErro);
      return json({ ok: true, auditoriaReferenciaPendente: true, mensagem: "Quitação efetivada. A referência do comprovante precisa de revisão pela equipe." });
    }
  }
  return json({ ok: true });
}

async function tentarLiberarCirurgia(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data, error } = await db.rpc("agenda_tentar_liberar_cirurgia", { p_agendamento_id: agendamentoId, p_usuario: usuario });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true, liberada: Boolean(data) });
}

async function ajustarPrazoCirurgico(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  const diasUteis = Number(body.diasUteis);
  if (!agendamentoId || ![1, 3, 5].includes(diasUteis)) return json({ erro: "Informe o agendamento e a quantidade de dias úteis (1, 3 ou 5)." }, 400);
  const db = createServiceSupabaseClient(env);
  const { data, error } = await db.rpc("agenda_cirurgica_ajustar_prazo", { p_agendamento_id: agendamentoId, p_dias_uteis: diasUteis, p_usuario: usuario });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true, novoPrazo: data });
}

async function liberarAgendaCirurgicaAgora(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  const { error } = await rpcAction(env, usuario, "agenda_cirurgica_liberar_manual", { p_agendamento_id: agendamentoId });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true });
}

async function agendarDataCirurgiaAdmin(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const clienteId = typeof body.clienteId === "string" ? body.clienteId : "";
  const data = typeof body.data === "string" ? body.data : "";
  const horario = typeof body.horario === "string" ? body.horario : "";
  if (!clienteId || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !horario) return json({ erro: "Informe cliente, data e horário válidos." }, 400);
  const db = createServiceSupabaseClient(env);
  const { error } = await db.rpc("agenda_reservar_cirurgia", { p_cliente_id: clienteId, p_data: data, p_horario: horario, p_usuario: usuario });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true, data });
}

async function confirmarPagamentoCirurgia(request: Request, env: Env, usuario: string) {
  const body = await parseBody(request);
  const agendamentoId = typeof body.agendamentoId === "string" ? body.agendamentoId : "";
  if (!agendamentoId) return json({ erro: "Agendamento não informado." }, 400);
  const { error } = await rpcAction(env, usuario, "agenda_confirmar_pagamento_cirurgia", { p_agendamento_id: agendamentoId });
  if (error) return erroPadrao(error, ERROS_CIRURGIA);
  return json({ ok: true });
}

async function abrirBloquearData(request: Request, env: Env, tabela: "datas" | "datas_liberacao_financeira") {
  const body = await parseBody(request);
  const data = typeof body.data === "string" ? body.data : "";
  const acao = body.acao;
  const vagas = Number(body.vagasTotais);
  const horariosPermitidos = ["09:00","09:30","10:00","10:30","11:00","11:30","12:00","12:30"];
  const horas: string[] = Array.isArray(body.horariosLiberados) ? body.horariosLiberados as string[] : [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json({ erro: "Informe uma data válida." }, 400);
  if (data < agoraSaoPaulo().data) return json({ erro: "Esta data já passou e não pode mais ser alterada." }, 409);
  if (acao !== "liberar" && acao !== "bloquear") return json({ erro: "A ação deve ser liberar ou bloquear." }, 400);
  const bloquear = acao === "bloquear";
  if (tabela === "datas" && !bloquear) {
    if (!Array.isArray(horas) || !horas.length || horas.some((h: unknown) => typeof h !== "string" || !horariosPermitidos.includes(h))
      || new Set(horas).size !== horas.length) {
      return json({ erro: "Escolha pelo menos um horário válido entre 09:00 e 12:30." }, 400);
    }
  }
  const db = createServiceSupabaseClient(env);
  const payload: Record<string, unknown> = {
    data,
    status: "disponivel",
    fechamento_manual: bloquear,
  };
  if (!bloquear) {
    if (tabela === "datas") {
      payload.horarios_liberados = [...horas].sort();
      payload.vagas_totais = horas.length;
    } else {
      payload.vagas_totais = Number.isFinite(vagas) && vagas > 0 ? Math.max(1, Math.floor(vagas)) : 1;
    }
  }
  // No calendário de termos, UPDATE explícito mantém os horários salvos
  // quando o Admin fecha o dia. Upsert parcial poderia restaurar o default.
  let atualizado: any;
  let error: any;
  if (tabela === "datas") {
    const existente = await db.from("datas").select("id").eq("data", data).maybeSingle();
    if (existente.error) return json({ erro: "Não foi possível verificar esta data." }, 503);
    const salvo = existente.data
      ? await db.from("datas").update(payload).eq("id", existente.data.id).select("*").maybeSingle()
      : await db.from("datas").insert(payload).select("*").maybeSingle();
    atualizado = salvo.data;
    error = salvo.error;
  } else {
    const salvo = await db.from(tabela).upsert(payload, { onConflict: "data" }).select("*").maybeSingle();
    atualizado = salvo.data;
    error = salvo.error;
  }
  if (error) {
    const motivo = String(error.message ?? "");
    if (motivo.includes("HORARIO_COM_AGENDAMENTO") || motivo.includes("CAPACIDADE_INFERIOR_RESERVAS"))
      return json({ erro: "Esta data já possui agendamentos que precisam permanecer liberados. Confira os horários ocupados." }, 409);
    return json({ erro: publicError(error) }, 500);
  }
  return json({ ok: true, data: atualizado });
}

export async function adminAgendaCentral(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/admin/central/")) return null;

  const denied = await exigirAdmin(request, env);
  if (denied) return denied;

  const sessao = await carregarSessaoAdmin(request, env);
  if (!sessao) return json({ erro: "Sessão administrativa expirada." }, 401);
  if (request.method !== "GET" && !origemSegura(request)) {
    return json({ erro: "Origem da requisição não autorizada." }, 403);
  }
  const usuario = `admin:${sessao.adminId}`;

  if (path === "/api/admin/central/etapa-operacional" && (request.method === "POST" || request.method === "GET")) {
    const colaborador = await buscarColaboradorAdminAtivo(sessao.adminId, env).catch(() => null);
    if (!colaborador || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.CLIENTES_EDITAR)
      || !temPermissaoAdmin(colaborador, PERMISSOES_ADMIN.AGENDA_GERENCIAR)) {
      return json({ erro: "Apenas administradores autorizados a editar clientes e gerenciar a agenda podem direcionar etapas." }, 403);
    }
    if (request.method === "GET") {
      const clienteId = url.searchParams.get("clienteId")??"";
      if (!/^[0-9a-fA-F-]{36}$/.test(clienteId)) return json({ erro:"Cliente inválida." },400);
      try {
        const d=await consultarOpcoesEtapa(env,clienteId);
        return json({opcoes:d.opcoes, etapaCalculada:d.etapaCalculada, requisitos:d.requisitos});
      } catch {return json({erro:"Não foi possível consultar os fluxos."},503);}
    }
    return direcionarEtapaCliente(request, env, usuario);
  }
  if(path==="/api/admin/central/etapa-operacional/assinatura-historica"&&request.method==="POST"){
    const colaborador=await buscarColaboradorAdminAtivo(sessao.adminId,env).catch(()=>null);
    if(!colaborador||!temPermissaoAdmin(colaborador,PERMISSOES_ADMIN.CLIENTES_EDITAR)
      ||!temPermissaoAdmin(colaborador,PERMISSOES_ADMIN.AGENDA_GERENCIAR))
      return json({erro:"Permissão administrativa para gestão de cliente e agenda necessária."},403);
    return certificarAssinaturaHistorica(request,env,usuario);
  }
  if(path==="/api/admin/central/etapa-operacional/custeio"&&request.method==="POST"){
    const semPermissao=await exigirPermissaoFinanceira(sessao.adminId,env);
    if(semPermissao)return semPermissao;
    return escolherCusteioPelaEquipe(request,env,usuario);
  }
  if (path === "/api/admin/central/etapa-operacional/solicitacao" && request.method === "POST") {
    const colaborador = await buscarColaboradorAdminAtivo(sessao.adminId,env).catch(()=>null);
    if (!colaborador || !temPermissaoAdmin(colaborador,PERMISSOES_ADMIN.CLIENTES_EDITAR))
      return json({erro:"Permissão de edição de clientes necessária."},403);
    return registrarSolicitacaoPelaEquipe(request,env,usuario);
  }
  if (path === "/api/admin/central/etapa-operacional/agendar-termos" && request.method === "POST") {
    const colaborador = await buscarColaboradorAdminAtivo(sessao.adminId,env).catch(()=>null);
    if (!colaborador || !temPermissaoAdmin(colaborador,PERMISSOES_ADMIN.CLIENTES_EDITAR)
      || !temPermissaoAdmin(colaborador,PERMISSOES_ADMIN.AGENDA_GERENCIAR))
      return json({erro:"Permissão de gerenciar agenda necessária."},403);
    return agendarTermosPelaEquipe(request,env,usuario);
  }
  if (path === "/api/admin/central/visao-geral" && request.method === "GET") return visaoGeral(env);
  const clienteMatch = path.match(/^\/api\/admin\/central\/cliente\/([^/]+)$/);
  if (clienteMatch && request.method === "GET") return clienteCentral(env, decodeURIComponent(clienteMatch[1]));
  if (path === "/api/admin/central/termos" && request.method === "GET") return agendaTermos(url, env);
  if (path === "/api/admin/central/cirurgia" && request.method === "GET") return agendaCirurgia(url, env);

  if (path === "/api/admin/central/termos/responsavel" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return definirResponsavelTermos(request, env, usuario);
  }
  if (path === "/api/admin/central/termos/devolver-escolha" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return liberarTermosParaNovaEscolha(request, env, usuario);
  }
  if (path === "/api/admin/central/termos/reagendar" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return reagendarTermosAgora(request, env, usuario);
  }
  if (path === "/api/admin/central/termos/data" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return abrirBloquearData(request, env, "datas");
  }

  if (path === "/api/admin/central/previsao" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return confirmarPrevisao(request, env, usuario);
  }
  if (path === "/api/admin/central/comparecimento" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return registrarComparecimento(request, env, usuario);
  }
  if (path === "/api/admin/central/quitacao" && request.method === "POST") {
    const semPermissao = await exigirPermissaoFinanceira(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return registrarQuitacao(request, env, usuario);
  }
  if (path === "/api/admin/central/liberar-tentativa" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return tentarLiberarCirurgia(request, env, usuario);
  }
  if (path === "/api/admin/central/prazo/ajustar" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return ajustarPrazoCirurgico(request, env, usuario);
  }
  if (path === "/api/admin/central/prazo/liberar-agora" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return liberarAgendaCirurgicaAgora(request, env, usuario);
  }

  if (path === "/api/admin/central/cirurgia/agendar" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return agendarDataCirurgiaAdmin(request, env, usuario);
  }
  if (path === "/api/admin/central/cirurgia/pagamento" && request.method === "POST") {
    const semPermissao = await exigirPermissaoFinanceira(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return confirmarPagamentoCirurgia(request, env, usuario);
  }
  if (path === "/api/admin/central/cirurgia/data" && request.method === "POST") {
    const semPermissao = await exigirPermissaoAgenda(sessao.adminId, env);
    if (semPermissao) return semPermissao;
    return abrirBloquearData(request, env, "datas_liberacao_financeira");
  }

  return null;
}
