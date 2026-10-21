import { regrasOperacionais } from "./regras-operacionais";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { carregarEtapaOperacional } from "./etapa-operacional";
import { resolverProgressao, fluxoValido } from "../src/lib/fluxoEtapa";
import type { EtapaOperacional } from "../src/lib/etapaOperacional";
import { requiredPaid } from "./agenda-elegibilidade";
import { getCookie, verificarTokenSessao } from "./session";
import { agoraSaoPaulo } from "./surgery-release";
import { dataCivilValida } from "../src/lib/dataCivil";
import { filtrarDatasCirurgiaConfirmadas } from "./agenda-disponibilidade-segura";
import { ocupacaoAgendaConfirmada } from "./agenda-consultas-seguras";

const COOKIE_NAME = "cliente_session";
const HORARIOS_VALIDOS = new Set(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30"]);

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function dataValida(valor: string | undefined) {
  return Boolean(valor && dataCivilValida(valor));
}

async function sessao(request: Request, env: Env) {
  if (!env.CLIENTE_SESSION_SECRET) return null;
  return verificarTokenSessao(getCookie(request, COOKIE_NAME), env.CLIENTE_SESSION_SECRET);
}

export async function agenda(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);
  const supabase = createServiceSupabaseClient(env);
  const { data: cliente } = await supabase.from("clientes")
    .select("id,nome_completo,procedimento,valor_contrato,quantidade_parcelas,status_revisao_financeira,financeiro_confirmado_em,financeiro_saldo_restante,financeiro_taxa_cartao,financeiro_total_com_taxa,financeiro_formas_custeio,custeio_confirmado_em,status_financeiro,status_cirurgia,data_atingiu_percentual,liberacao_financeira_solicitada_em,updated_at")
    .eq("id", s.clienteId)
    .single();
  if (!cliente) return json({ erro: "Cliente não encontrada." }, 404);
  // Apenas o identificador público da etapa; motivos e nomes dos administradores
  // permanecem restritos ao painel interno e ao histórico de auditoria.
  const direcaoInterna = await carregarEtapaOperacional(supabase, cliente.id);

  const { data: agendamentos } = await supabase.from("agendamentos")
    .select("id,data_id,status,horario_termos,termos_assinados_em,comparecimento_status,comparecimento_em,quitacao_status,quitacao_em,previsao_cirurgia,previsao_cirurgia_confirmada_em,data_cirurgia,horario_cirurgia,valor_contrato,agenda_cirurgica_liberada_em,cirurgia_escolhida_em,processo_concluido_em,created_at,datas(data)")
    .eq("cliente_id", cliente.id)
    .in("status", ["confirmado", "realizado"])
    .order("created_at", { ascending: false });
  let ativo: any = (agendamentos ?? []).find((a: any) => a.status === "confirmado") ?? null;
  const concluido = (agendamentos ?? []).find((a: any) => a.status === "realizado") ?? null;
  // A passagem do dia NÃO autoriza reagendamento: só uma ação explícita
  // do Admin ("Deixar a cliente escolher no app") publica o calendário.
  let retornoTermos: { motivo: "ausencia" | "sem_quitacao"; dataTermos: string | null } | null = null;
  let decisaoReagendamentoPendente = false;
  let reagendamentoAdmin = false;
  if (ativo) {
    // Distinção entre primeiro agendamento e nova data escolhida pela equipe.
    const { data: acaoReagendar } = await supabase.from("logs_alteracoes")
      .select("id")
      .eq("entidade", "agendamentos")
      .eq("entidade_id", ativo.id)
      .eq("acao", "reagendou_termos")
      .limit(1)
      .maybeSingle();
    reagendamentoAdmin = Boolean(acaoReagendar);
  } else if (!concluido && cliente.status_revisao_financeira === "aprovada") {
    const { data: cancelado, error: erroRetorno } = await supabase.from("agendamentos")
      .select("id,comparecimento_status,quitacao_status,datas(data)")
      .eq("cliente_id", cliente.id)
      .eq("status", "cancelado")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!erroRetorno && cancelado) {
      const antigo = cancelado as any;
      const { data: liberacao } = await supabase.from("logs_alteracoes")
        .select("id")
        .eq("entidade", "agendamentos")
        .eq("entidade_id", antigo.id)
        .eq("acao", "liberou_termos_para_nova_escolha")
        .limit(1)
        .maybeSingle();
      if (liberacao) {
        retornoTermos = {
          motivo: antigo.comparecimento_status === "nao_compareceu" ? "ausencia" : "sem_quitacao",
          dataTermos: antigo.datas?.data ?? null,
        };
      } else if (antigo.comparecimento_status === "nao_compareceu" || antigo.quitacao_status === "nao_realizada") {
        // A equipe registrou a ocorrência, mas ainda não definiu quem reagenda.
        decisaoReagendamentoPendente = true;
      }
    }
  }
  // A liberação automática após os 5 dias úteis é processada pelo cron do
  // banco (migration_065). Este GET é estritamente somente leitura.
  const agendamentoCorrente: any = ativo ?? concluido ?? null;
  // Fonte de verdade da liberação é agendamentos.agenda_cirurgica_liberada_em
  // (gravado por agenda_tentar_liberar_cirurgia/agenda_cirurgica_liberar_manual
  // no backend) — nunca recalculado aqui.
  const agendaCirurgicaLiberarEm = agendamentoCorrente?.agenda_cirurgica_liberada_em ?? null;
  const cartaDeCredito = Number(agendamentoCorrente?.valor_contrato ?? cliente.valor_contrato ?? 0);

  const { data: elegivel } = await supabase.rpc("pode_agendar", { p_cliente_id: cliente.id });

  const { data: solicitacao } = await supabase.from("solicitacoes_liberacao_financeira")
    .select("id,forma_custeio,saldo_restante,taxa_cartao,total_com_taxa,status,observacao,agendamento_id,created_at,updated_at")
    .eq("cliente_id", cliente.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const agendamentoId = ativo?.id ?? concluido?.id ?? null;
  const { data: remarcacoes } = agendamentoId
    ? await supabase.from("solicitacoes_remarcacao_agendamento")
      .select("id,tipo,status,data_solicitada,horario_termos,observacao,created_at,updated_at")
      .eq("cliente_id", cliente.id)
      .eq("agendamento_id", agendamentoId)
      .order("created_at", { ascending: false })
    : { data: [] as any[] };

  // Produção: o backend sempre usa a data real de São Paulo. Nenhum cookie
  // ou controle do frontend pode alterar o relógio usado para disponibilidade.
  const hoje = agoraSaoPaulo().data;
  const { data: datasDisponiveis, error: erroDatasDisponiveis } = await supabase.from("datas")
    .select("id,data,vagas_totais,horarios_liberados,fechamento_manual")
    .eq("status", "disponivel")
    .eq("fechamento_manual", false)
    .gte("data", hoje)
    .order("data", { ascending: true });
  // Jamais traduzir falta da coluna (migration pendente) para "sem vagas".
  // Sem horários publicados não se deve permitir reserva em slot presumido.
  const erroDisponibilidadeTermos: "horarios_nao_configurados" | "falha_consulta" | null =
    erroDatasDisponiveis
      ? (erroDatasDisponiveis.code === "42703" || /horarios_liberados/i.test(erroDatasDisponiveis.message ?? "")
        ? "horarios_nao_configurados"
        : "falha_consulta")
      : null;
  if (erroDisponibilidadeTermos) {
    console.error("Agenda de termos indisponível para escolha; verificar a migração de horários.", {
      codigo: erroDatasDisponiveis?.code,
      tipo: erroDisponibilidadeTermos,
    });
  }
  const { data: agendamentosAtivos, error: erroOcupacaoTermos } = await supabase.from("agendamentos")
    .select("data_id,horario_termos").in("status", ["confirmado", "realizado"]);
  const ocupacao = new Map<string, number>();
  const horariosOcupados = new Set<string>();
  for (const a of agendamentosAtivos ?? []) {
    ocupacao.set(a.data_id, (ocupacao.get(a.data_id) ?? 0) + 1);
    horariosOcupados.add(`${a.data_id}:${String(a.horario_termos ?? "").slice(0, 5)}`);
  }
  // A fonte de verdade dos horarios habilitados e o Admin, nao o navegador.
  // Um horario ja reservado nao e anunciado a mais nenhuma cliente.
  const agoraAgenda = agoraSaoPaulo();
  const datas = (erroDatasDisponiveis || erroOcupacaoTermos ? [] : (datasDisponiveis ?? [])).map((d: any) => {
    const horarios = (Array.isArray(d.horarios_liberados) ? d.horarios_liberados : [])
      .filter((h: string) => d.data !== agoraAgenda.data || h > agoraAgenda.hora)
      .filter((h: string) => !horariosOcupados.has(`${d.id}:${h}`))
      .map((horario: string) => ({ id: d.id, horario, vagasRestantes: 1 }));
    return {
      id: d.id,
      data: d.data,
      vagasRestantes: Math.max(0, Math.min(horarios.length, Number(d.vagas_totais) - (ocupacao.get(d.id) ?? 0))),
      horarios,
    };
  }).filter((d) => d.vagasRestantes > 0);

  const cirurgicaLiberada = Boolean(agendaCirurgicaLiberarEm) && !agendamentoCorrente?.data_cirurgia;
  let datasCirurgiaDisponiveis: Array<{ id: string; data: string; vagasRestantes: number }> = [];
  if (cirurgicaLiberada) {
    const { data: datasCirurgia, error: erroDatasCirurgia } = await supabase.from("datas_liberacao_financeira")
      .select("id,data,status,fechamento_manual,vagas_totais")
      .eq("status", "disponivel")
      .eq("fechamento_manual", false)
      .gte("data", hoje)
      .order("data", { ascending: true });
    const { data: cirurgias, error: erroOcupacaoCirurgia } = await supabase.from("agendamentos")
      .select("data_cirurgia")
      .in("status", ["confirmado", "realizado"])
      .not("data_cirurgia", "is", null);
    const ocupacaoCirurgia = new Map<string, number>();
    for (const a of cirurgias ?? []) {
      const data = (a as any).data_cirurgia as string | null;
      if (!data) continue;
      ocupacaoCirurgia.set(data, (ocupacaoCirurgia.get(data) ?? 0) + 1);
    }
    // V46 §17: a cliente não vê mês em que sua carta de crédito não caiba no
    // teto de R$ 100.000 — usa a mesma função SQL do backend
    // (agenda_comprometimento_mes), não uma soma recalculada aqui.
    const mesesDatas = Array.from(new Set((datasCirurgia ?? []).map((d: any) => String(d.data).slice(0, 7))));
    const comprometidoPorMes = new Map<string, number>();
    await Promise.all(mesesDatas.map(async (mes) => {
      const { data: comprometido, error: erroComprometido } = await supabase.rpc("agenda_comprometimento_mes", { p_mes: `${mes}-01`, p_excluir_cliente: cliente.id });
      // Não confundir falha da RPC ou retorno vazio com comprometimento zero:
      // o mês fica indisponível até a consulta ser confirmada.
      const valor = Number(comprometido);
      if (!erroComprometido && comprometido !== null && comprometido !== undefined && Number.isFinite(valor) && valor >= 0) {
        comprometidoPorMes.set(mes, valor);
      }
    }));
    // Regra interna (migration_076): só a partir da data dos termos + intervalo
    // configurado (padrão 90 dias). Antes disso, as datas não são enviadas e o
    // calendário da cliente as mostra como lotadas.
    const { data: dataMinima, error: erroDataMinima } = await supabase.rpc("agenda_data_minima_cirurgia", { p_agendamento_id: agendamentoCorrente.id });
    if (erroDataMinima) console.error("Falha ao calcular a data mínima da cirurgia:", erroDataMinima);
    const primeiraData = typeof dataMinima === "string" ? dataMinima.slice(0, 10) : null;
    datasCirurgiaDisponiveis = filtrarDatasCirurgiaConfirmadas(
      datasCirurgia ?? [],
      ocupacaoCirurgia,
      comprometidoPorMes,
      primeiraData,
      cartaDeCredito,
      regrasOperacionais().tetoMensalOperacional,
      !erroDatasCirurgia && !erroOcupacaoCirurgia && !erroDataMinima,
    );
  }

  const mapAgendamento = (a: any) => a ? {
    id: a.id,
    data: a.datas?.data,
    horario: a.horario_termos ? String(a.horario_termos).slice(0, 5) : null,
    termosAssinadosEm: a.termos_assinados_em ?? null,
    comparecimentoStatus: a.comparecimento_status ?? "pendente",
    quitacaoStatus: a.quitacao_status ?? "pendente",
    previsaoCirurgia: a.previsao_cirurgia ?? null,
    dataCirurgia: a.data_cirurgia ?? null,
    horarioCirurgia: a.horario_cirurgia ? String(a.horario_cirurgia).slice(0, 5) : null,
    status: a.status,
  } : null;

  // A cliente só recebe o fluxo real selecionado, nunca a justificativa,
  // o nome do administrador ou o aviso genérico de alteração.
  // Eventos anteriores ao direcionamento não fazem etapas avançarem.
  let etapaOperacional: { etapa: EtapaOperacional; fluxo: import("../src/lib/fluxoEtapa").FluxoReal; exibicaoAgenda?: "auto" | "mostrar" | "ocultar" } | null = null;
  if (direcaoInterna && fluxoValido(direcaoInterna.fluxo) &&
      !(agendamentos ?? []).some((a: any) => Boolean(a.processo_concluido_em))) {
    let pagasAgora = 0;
    let totalParcelas = Number(cliente.quantidade_parcelas ?? 12);
    if(direcaoInterna.fluxo==="percentual" || direcaoInterna.fluxo==="elegivel") {
      const r = await supabase.from("boletos").select("status").eq("cliente_id",cliente.id);
      if (!r.error) { pagasAgora = (r.data??[]).filter((b:any)=>b.status==="pago").length; totalParcelas = (r.data??[]).length || totalParcelas; }
    }
    const a:any = ativo ?? concluido;
    const resultadoLibera = await supabase.rpc("agenda_liberada", { p_cliente_id:cliente.id });
    const liberadaConformeBanco = !resultadoLibera.error && resultadoLibera.data === true;
    const fluxo=resolverProgressao(direcaoInterna.fluxo,direcaoInterna.em,{
      parcelasPagas:pagasAgora,
      parcelasIniciais:Number(direcaoInterna.marcoInicial??0),
      parcelasNecessarias:requiredPaid(totalParcelas),
      solicitacaoEm:cliente.liberacao_financeira_solicitada_em,
      revisaoStatus:cliente.status_revisao_financeira??null,
      revisaoAtualizadaEm:cliente.updated_at??null,
      custeioAtualizadoEm:solicitacao?.updated_at??null,
      custeioStatus:solicitacao?.status??null,
      termosCriadosEm:a?.created_at??null,
      assinaturaEm:a?.comparecimento_em??a?.termos_assinados_em??null,
      quitacaoEm:a?.quitacao_em??null,
      liberacaoCirurgicaEm:a?.agenda_cirurgica_liberada_em??null,
      cirurgiaEscolhidaEm:a?.cirurgia_escolhida_em??null,
      conclusaoEm:a?.processo_concluido_em??null,
      agendaTermosLiberada:liberadaConformeBanco,
    });
    if(fluxo) etapaOperacional={etapa:direcaoInterna.etapa,fluxo,exibicaoAgenda:direcaoInterna.exibicaoAgenda ?? "auto"};
  }

  return json({
    cliente: { id: cliente.id, nome: cliente.nome_completo, procedimento: cliente.procedimento },
    elegibilidade: {
      elegivel: Boolean(elegivel),
      // V46: atingir o percentual não move sozinha para Levantamentos. Fonte
      // de verdade é a coluna dedicada clientes.liberacao_financeira_
      // solicitada_em (gravada só por cliente_solicitar_liberacao_
      // financeira) — nunca status_revisao_financeira/financeiro_confirmado_
      // em, que são conceitos diferentes (julgamento do admin, não o clique
      // da cliente) e podem mudar por outros caminhos (ex.: reenvio após
      // "recusada" em worker/client-boletos.ts).
      liberacaoFinanceiraSolicitada: Boolean(cliente.liberacao_financeira_solicitada_em),
      liberacaoFinanceiraSolicitadaEm: cliente.liberacao_financeira_solicitada_em ?? null,
    },
    termosAguardandoNovaEscolha: Boolean(cliente.financeiro_confirmado_em) && !ativo,
    retornoTermos,
    etapaOperacional,
    erroDisponibilidadeTermos,
    decisaoReagendamentoPendente,
    reagendamentoAdmin,
    financeiro: {
      statusRevisao: cliente.status_revisao_financeira ?? null,
      saldoRestante: cliente.financeiro_saldo_restante ?? null,
      taxaCartao: cliente.financeiro_taxa_cartao ?? 5.4,
      totalComTaxa: cliente.financeiro_total_com_taxa ?? null,
      formasCusteio: Array.isArray(cliente.financeiro_formas_custeio) ? cliente.financeiro_formas_custeio : [],
      custeioConfirmadoEm: cliente.custeio_confirmado_em ?? null,
      statusFinanceiro: cliente.status_financeiro ?? null,
      statusCirurgia: cliente.status_cirurgia ?? null,
    },
    solicitacaoLiberacaoFinanceira: solicitacao ?? null,
    remarcacoes: remarcacoes ?? [],
    agendamentoAtivo: mapAgendamento(ativo),
    agendamentoConcluido: mapAgendamento(concluido),
    datasDisponiveis: datas,
    datasCirurgiaDisponiveis,
    agendaCirurgicaLiberarEm,
    agendaCirurgicaLiberada: cirurgicaLiberada,
    dataTesteAtiva: null,
  });
}

export async function agendar(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);
  let body: any;
  try { body = await request.json(); } catch { return json({ erro: "Requisição inválida." }, 400); }
  const dataId = body?.dataId as string | undefined;
  const horario = body?.horario as string | undefined;
  if (!dataId || !horario || !HORARIOS_VALIDOS.has(horario)) return json({ erro: "Escolha a data e o horário da assinatura." }, 400);
  const supabase = createServiceSupabaseClient(env);
  const { data: cliente } = await supabase.from("clientes").select("id,valor_contrato,status_revisao_financeira,financeiro_saldo_restante").eq("id", s.clienteId).single();
  if (!cliente) return json({ erro: "Cliente não encontrada." }, 404);
  if (cliente.status_revisao_financeira !== "aprovada" || cliente.financeiro_saldo_restante == null) {
    return json({ erro: "O levantamento financeiro ainda não foi concluído." }, 409);
  }
  const { data: custeioEscolhido } = await supabase.from("solicitacoes_liberacao_financeira")
    .select("id")
    .eq("cliente_id", cliente.id)
    .in("status", ["pendente", "em_analise", "aprovada"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!custeioEscolhido) return json({ erro: "Escolha primeiro a forma de pagamento do saldo restante para liberar a escolha da data." }, 409);
  const { data: agendamentoId, error } = await supabase.rpc("agendar_data", {
    p_cliente_id: cliente.id,
    p_data_id: dataId,
    p_valor_contrato: cliente.valor_contrato,
    p_horario_termos: horario,
  });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("DATA_INDISPONIVEL")) return json({ erro: "Essa data não está mais disponível." }, 409);
    if (m.includes("CLIENTE_JA_AGENDADA")) return json({ erro: "Você já tem uma data confirmada. Fale conosco para remarcar." }, 409);
    if (m.includes("VAGAS_ESGOTADAS")) return json({ erro: "As vagas dessa data acabaram de se esgotar." }, 409);
    if (m.includes("HORARIO_NAO_LIBERADO") || m.includes("HORARIO_ESGOTADO") || m.includes("HORARIO_ENCERRADO")) return json({ erro: "Este horário não está mais disponível. Atualize a agenda e escolha outro." }, 409);
    console.error("Falha ao confirmar agendamento:", error);
    return json({ erro: "Não foi possível confirmar sua data. Tente novamente." }, 500);
  }
  const { data: dataAlvo } = await supabase.from("datas").select("id,data").eq("id", dataId).single();
  await supabase.from("solicitacoes_liberacao_financeira")
    .update({ agendamento_id: agendamentoId })
    .eq("cliente_id", cliente.id)
    .in("status", ["pendente", "em_analise", "aprovada"])
    .is("agendamento_id", null);
  return json({ ok: true, agendamentoId, data: dataAlvo?.data, horario });
}

const HORARIOS_CIRURGIA_VALIDOS = new Set(["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30", "16:00"]);

export async function agendarCirurgia(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);
  let body: any;
  try { body = await request.json(); } catch { return json({ erro: "Requisição inválida." }, 400); }
  const data = body?.data as string | undefined;
  const horario = body?.horario as string | undefined;
  if (!data || !dataValida(data)) return json({ erro: "Escolha a data da cirurgia." }, 400);
  if (!horario || !HORARIOS_CIRURGIA_VALIDOS.has(horario)) return json({ erro: "Escolha um horário válido." }, 400);

  const supabase = createServiceSupabaseClient(env);
  // agenda_reservar_cirurgia_cliente (migration_076) aplica o intervalo mínimo
  // após os termos e delega para agenda_reservar_cirurgia (migration_070), que
  // valida na mesma transação: agenda liberada, previsão como piso, capacidade
  // da data e o teto mensal de R$ 100.000 — nada disso é recalculado aqui.
  const { error } = await supabase.rpc("agenda_reservar_cirurgia_cliente", { p_cliente_id: s.clienteId, p_data: data, p_horario: horario, p_usuario: `cliente:${s.clienteId}` });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("AGENDA_CIRURGICA_NAO_LIBERADA")) return json({ erro: "Sua agenda cirúrgica ainda não foi liberada." }, 409);
    if (m.includes("ANTES_DA_PREVISAO")) return json({ erro: "Escolha uma data igual ou posterior à previsão confirmada pela equipe." }, 409);
    if (m.includes("DATA_CIRURGIA_LOTADA")) return json({ erro: "Essa data está lotada. Escolha outra data disponível." }, 409);
    if (m.includes("DATA_PASSADA")) return json({ erro: "Escolha uma data futura." }, 409);
    if (m.includes("DATA_CIRURGIA_INDISPONIVEL")) return json({ erro: "Essa data não foi liberada pela equipe ou já não está disponível." }, 409);
    if (m.includes("VAGAS_ESGOTADAS")) return json({ erro: "As vagas dessa data acabaram de se esgotar." }, 409);
    if (m.includes("HORARIO_OCUPADO")) return json({ erro: "Esse horário acabou de ser ocupado nessa data." }, 409);
    if (m.includes("HORARIO_INVALIDO")) return json({ erro: "Escolha um horário válido." }, 409);
    if (m.includes("TETO_MENSAL_EXCEDIDO")) return json({ erro: "O teto financeiro mensal para cirurgias já foi atingido nesse mês. Escolha outra data." }, 409);
    console.error("Falha ao confirmar data da cirurgia:", error);
    return json({ erro: "Não foi possível confirmar a data da cirurgia." }, 500);
  }
  return json({ ok: true, data, horario });
}

const FORMAS_CUSTEIO = ["cartao", "pix", "cheques", "boleto_100"] as const;
type FormaCusteio = (typeof FORMAS_CUSTEIO)[number];

export async function solicitarLiberacaoFinanceira(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);
  let body: any;
  try { body = await request.json(); } catch { return json({ erro: "Requisição inválida." }, 400); }
  const formaCusteio = body?.formaCusteio as FormaCusteio | undefined;
  if (!formaCusteio || !FORMAS_CUSTEIO.includes(formaCusteio)) return json({ erro: "Escolha uma forma de custeio válida." }, 400);

  const supabase = createServiceSupabaseClient(env);
  const { data: cliente, error: erroCliente } = await supabase.from("clientes")
    .select("id,nome_completo,status_revisao_financeira,financeiro_saldo_restante,financeiro_taxa_cartao,financeiro_total_com_taxa,financeiro_formas_custeio")
    .eq("id", s.clienteId)
    .single();
  if (erroCliente || !cliente) return json({ erro: "Cliente não encontrada." }, 404);
  if (cliente.status_revisao_financeira !== "aprovada" || cliente.financeiro_saldo_restante == null) {
    return json({ erro: "O levantamento financeiro ainda não foi confirmado pela nossa equipe." }, 409);
  }

  const formasPermitidas = (Array.isArray(cliente.financeiro_formas_custeio) ? cliente.financeiro_formas_custeio : []) as string[];
  if (!formasPermitidas.includes(formaCusteio)) return json({ erro: "Essa forma de custeio não está disponível para o seu contrato." }, 409);

  const saldoRestante = Math.round(Number(cliente.financeiro_saldo_restante) * 100) / 100;
  const taxaCartao = formaCusteio === "cartao" ? Number(cliente.financeiro_taxa_cartao ?? 5.4) : 0;
  const totalComTaxa = formaCusteio === "cartao"
    ? Math.round((saldoRestante * (1 + taxaCartao / 100)) * 100) / 100
    : saldoRestante;

  const { data: agendamentoAtivo } = await supabase.from("agendamentos")
    .select("id")
    .eq("cliente_id", cliente.id)
    .eq("status", "confirmado")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: existente } = await supabase.from("solicitacoes_liberacao_financeira")
    .select("id,status,agendamento_id")
    .eq("cliente_id", cliente.id)
    .in("status", ["pendente", "em_analise", "aprovada"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const observacao = "Forma de pagamento escolhida pela cliente. O saldo restante deverá ser quitado no ato da assinatura dos termos.";

  if (existente) {
    const { data: atualizada, error: erroAtualizacao } = await supabase.from("solicitacoes_liberacao_financeira")
      .update({
        forma_custeio: formaCusteio,
        saldo_restante: saldoRestante,
        taxa_cartao: taxaCartao,
        total_com_taxa: totalComTaxa,
        status: "aprovada",
        observacao,
        agendamento_id: existente.agendamento_id ?? agendamentoAtivo?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existente.id)
      .select("id,forma_custeio,saldo_restante,taxa_cartao,total_com_taxa,status,observacao,agendamento_id,created_at")
      .single();
    if (erroAtualizacao) { console.error("Falha ao atualizar forma de custeio:", erroAtualizacao); return json({ erro: "Não foi possível salvar sua forma de pagamento." }, 500); }
    return json({ solicitacao: atualizada });
  }

  const { data, error } = await supabase.from("solicitacoes_liberacao_financeira").insert({
    cliente_id: cliente.id,
    agendamento_id: agendamentoAtivo?.id ?? null,
    forma_custeio: formaCusteio,
    saldo_restante: saldoRestante,
    taxa_cartao: taxaCartao,
    total_com_taxa: totalComTaxa,
    status: "aprovada",
    observacao,
  }).select("id,forma_custeio,saldo_restante,taxa_cartao,total_com_taxa,status,observacao,agendamento_id,created_at").single();
  if (error) { console.error("Falha ao registrar forma de custeio:", error); return json({ erro: "Não foi possível salvar sua forma de pagamento." }, 500); }

  await supabase.from("logs_alteracoes").insert({
    usuario: `cliente:${cliente.id}`,
    acao: "escolheu_forma_custeio_saldo",
    entidade: "solicitacoes_liberacao_financeira",
    entidade_id: data.id,
    detalhes: { cliente_id: cliente.id, formaCusteio, saldoRestante, taxaCartao, totalComTaxa, agendamentoId: agendamentoAtivo?.id ?? null },
  });
  return json({ solicitacao: data });
}

export async function remarcarAgendamento(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);
  let body: any;
  try { body = await request.json(); } catch { return json({ erro: "Requisição inválida." }, 400); }
  // A escolha cirúrgica confirmada é somente leitura no app da cliente.
  // O endpoint anterior de remarcação não deve aceitar pedidos dessa etapa.
  if (body?.tipo === "cirurgia") {
    return json({ erro: "A data da sua cirurgia já foi confirmada e não pode ser alterada pelo aplicativo." }, 409);
  }
  const tipo: "termos" | "cirurgia" = body?.tipo === "cirurgia" ? "cirurgia" : "termos";
  const dataId = typeof body?.dataId === "string" ? body.dataId : undefined;
  const dataEscolhida = typeof body?.data === "string" ? body.data : undefined;
  const horario = typeof body?.horario === "string" ? body.horario : undefined;

  if (tipo === "termos" && (!dataId || !horario || !HORARIOS_VALIDOS.has(horario))) {
    return json({ erro: "Escolha a nova data e o horário da assinatura." }, 400);
  }
  if (tipo === "cirurgia" && (!dataEscolhida || !dataValida(dataEscolhida))) {
    return json({ erro: "Escolha a nova data da cirurgia." }, 400);
  }

  const supabase = createServiceSupabaseClient(env);
  const { data: agendamento, error: erroAgendamento } = await supabase.from("agendamentos")
    .select("id,data_id,horario_termos,termos_assinados_em,agenda_cirurgica_liberada_em,previsao_cirurgia,datas(data)")
    .eq("cliente_id", s.clienteId)
    .eq("status", "confirmado")
    .maybeSingle();
  if (erroAgendamento) return json({ erro: "Não foi possível verificar seu agendamento neste momento." }, 503);
  if (!agendamento) return json({ erro: "Não existe um agendamento confirmado para alterar." }, 409);

  // A assinatura dos termos só pode ser remarcada uma única vez: uma solicitação
  // já existente (aprovada, recusada ou ainda pendente) esgota essa exceção.
  if (tipo === "termos") {
    const { data: jaUsada, error: erroRemarcacaoAnterior } = await supabase.from("solicitacoes_remarcacao_agendamento")
      .select("id")
      .eq("agendamento_id", agendamento.id)
      .eq("tipo", "termos")
      .maybeSingle();
    // Erro de consulta NÃO significa que a cliente ainda tenha uma exceção.
    if (erroRemarcacaoAnterior) return json({ erro: "Não foi possível verificar o histórico de alterações de data." }, 503);
    if (jaUsada) return json({ erro: "Você já utilizou sua única alteração de data para a assinatura dos termos. Fale com nossa equipe se precisar de outra exceção." }, 409);
  }

  let dataSolicitada: string;
  if (tipo === "termos") {
    const { data: dataAlvo, error: erroDataAlvo } = await supabase.from("datas").select("id,data,vagas_totais,status").eq("id", dataId!).maybeSingle();
    if (erroDataAlvo) return json({ erro: "Não foi possível verificar a disponibilidade desta data." }, 503);
    if (!dataAlvo || dataAlvo.status !== "disponivel") return json({ erro: "Essa data não está mais disponível." }, 409);
    const contagem = await supabase.from("agendamentos").select("id", { count: "exact", head: true }).eq("data_id", dataId!).eq("status", "confirmado").neq("id", agendamento.id);
    const ocupacaoConfirmada = ocupacaoAgendaConfirmada(contagem);
    if (ocupacaoConfirmada === null) return json({ erro: "Não foi possível confirmar as vagas desta data." }, 503);
    if (ocupacaoConfirmada >= dataAlvo.vagas_totais) return json({ erro: "As vagas dessa data acabaram de se esgotar." }, 409);
    dataSolicitada = dataAlvo.data;
  } else {
    if (!(agendamento as any).agenda_cirurgica_liberada_em) return json({ erro: "Sua agenda cirúrgica ainda não foi liberada." }, 409);
    const previsao = (agendamento as any).previsao_cirurgia as string | null;
    if (previsao && dataEscolhida! < previsao) return json({ erro: `A cirurgia só pode ser agendada a partir de ${previsao.split("-").reverse().join("/")}.` }, 409);
    const { data: dataAlvo, error: erroDataAlvo } = await supabase.from("datas_liberacao_financeira").select("id,data,status,fechamento_manual,vagas_totais").eq("data", dataEscolhida!).maybeSingle();
    if (erroDataAlvo) return json({ erro: "Não foi possível verificar a disponibilidade desta data." }, 503);
    if (!dataAlvo || dataAlvo.status !== "disponivel" || dataAlvo.fechamento_manual) return json({ erro: "Essa data não foi liberada pela equipe ou já não está disponível." }, 409);
    const contagem = await supabase.from("agendamentos").select("id", { count: "exact", head: true }).in("status", ["confirmado", "realizado"]).eq("data_cirurgia", dataEscolhida!).neq("id", agendamento.id);
    const ocupacaoConfirmada = ocupacaoAgendaConfirmada(contagem);
    if (ocupacaoConfirmada === null) return json({ erro: "Não foi possível confirmar as vagas desta data." }, 503);
    if (ocupacaoConfirmada >= dataAlvo.vagas_totais) return json({ erro: "Essa data acabou de ser ocupada. Escolha outra data disponível." }, 409);
    dataSolicitada = dataEscolhida!;
  }

  const payload = {
    cliente_id: s.clienteId,
    agendamento_id: agendamento.id,
    tipo,
    data_id: tipo === "termos" ? dataId! : null,
    data_solicitada: dataSolicitada,
    horario_termos: tipo === "termos" ? horario! : null,
    status: "pendente",
    updated_at: new Date().toISOString(),
  };

  const { data: solicitacao, error } = tipo === "termos"
    ? await supabase.from("solicitacoes_remarcacao_agendamento").insert(payload).select("id,tipo,status,data_solicitada,horario_termos,created_at").single()
    : await supabase.from("solicitacoes_remarcacao_agendamento").upsert(payload, { onConflict: "agendamento_id,tipo" }).select("id,tipo,status,data_solicitada,horario_termos,created_at").single();
  if (error) { console.error("Falha ao registrar solicitação de remarcação:", error); return json({ erro: "Não foi possível enviar sua solicitação de alteração." }, 500); }

  return json({
    ok: true,
    solicitacao,
    mensagem: "Sua solicitação de alteração foi enviada para análise. O prazo é de até 5 dias úteis. Sua agenda atual permanece inalterada até a autorização.",
  });
}

/**
 * V46 — Etapa 1 (Elegibilidade e solicitação): atingir o percentual mínimo
 * de parcelas pagas NÃO move a cliente para Levantamentos sozinho. Só este
 * clique explícito, feito pela própria cliente no app, registra a
 * solicitação e move a cliente para a fila de Levantamentos no admin.
 *
 * Chama a RPC `cliente_solicitar_liberacao_financeira`
 * (migration_064_agenda_v46_regras_definitivas.sql), que grava em
 * `clientes.liberacao_financeira_solicitada_em` — coluna DEDICADA, não
 * compartilhada com `status_revisao_financeira`/`financeiro_confirmado_em`
 * (conceitos diferentes: julgamento do admin, não o clique da cliente).
 * Elegibilidade é revalidada no servidor dentro da RPC, nunca confiando em
 * nada enviado pelo cliente. Idempotente e concorrência-segura (a RPC usa
 * `for update`): duas chamadas simultâneas resultam em um único timestamp
 * e um único registro de auditoria.
 */
export async function solicitarLiberacaoEtapa1(request: Request, env: Env): Promise<Response> {
  const s = await sessao(request, env);
  if (!s) return json({ erro: "Sessão expirada." }, 401);

  const supabase = createServiceSupabaseClient(env);
  const jaSolicitadaAntes = await supabase.from("clientes").select("liberacao_financeira_solicitada_em").eq("id", s.clienteId).maybeSingle();
  const jaSolicitado = Boolean(jaSolicitadaAntes.data?.liberacao_financeira_solicitada_em);

  const { data: cliente, error } = await supabase.rpc("cliente_solicitar_liberacao_financeira", { p_cliente_id: s.clienteId });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("CLIENTE_NAO_ENCONTRADA")) return json({ erro: "Cliente não encontrada." }, 404);
    if (m.includes("PERCENTUAL_MINIMO_NAO_ATINGIDO")) return json({ erro: "Você ainda não atingiu a quantidade mínima de parcelas pagas para solicitar a liberação financeira." }, 409);
    console.error("Falha ao solicitar liberação financeira (Etapa 1):", error);
    return json({ erro: "Não foi possível registrar a solicitação." }, 500);
  }

  return json({ ok: true, liberacaoFinanceiraSolicitada: true, liberacaoFinanceiraSolicitadaEm: (cliente as any)?.liberacao_financeira_solicitada_em ?? null, jaSolicitado });
}
