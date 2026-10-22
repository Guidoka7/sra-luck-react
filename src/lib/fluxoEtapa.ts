import type { EtapaOperacional } from "./etapaOperacional";
import type { EtapaAgenda } from "@/components/cliente/agenda/agendaEtapa";

/** Exatamente os cartões e componentes já existentes na Agenda da cliente. */
export const FLUXOS_REAIS = [
  { id: "percentual", etapa: "preEligibility", titulo: "Pagando parcelas", resumo: "Exibir parcelas pagas e o acesso ao Financeiro.", proximo: "Após a elegibilidade, solicitar liberação financeira." },
  { id: "elegivel", etapa: "preEligibility", titulo: "Solicitar liberação financeira", resumo: "Exibir a solicitação de liberação já existente no aplicativo.", proximo: "Após a solicitação, o levantamento seguirá para conferência." },
  { id: "levantamento", etapa: "financialReview", titulo: "Conferência do financeiro", resumo: "Mostrar levantamento em andamento e manter a agenda bloqueada.", proximo: "Após aprovação real, apresentar escolha do pagamento." },
  { id: "levantamento_prazo5", etapa: "financialReview", titulo: "Prazo de até 5 dias úteis", resumo: "Mostrar o prazo operacional de até cinco dias úteis da revisão financeira, com a agenda bloqueada.", proximo: "Após a conclusão do levantamento, a cliente segue para as opções de pagamento liberadas." },
  { id: "ajuste", etapa: "financialReview", titulo: "Ajuste no levantamento", resumo: "Exibir orientação de correção da revisão financeira.", proximo: "Reenvio e nova conferência pelas ações existentes." },
  { id: "pagamento", etapa: "financialReview", titulo: "Escolha da forma de pagamento", resumo: "Exibir as opções reais de quitação do saldo restante.", proximo: "Depois da escolha, a agenda de termos dependerá da liberação real." },
  { id: "custeio_analise", etapa: "financialReview", titulo: "Confirmação da forma de pagamento", resumo: "Mostrar pagamento em análise, sem antecipar aprovação.", proximo: "A agenda de termos será liberada somente com os requisitos cumpridos." },
  { id: "data", etapa: "termsConfirmed", titulo: "Agenda para escolha dos termos", resumo: "Exibir datas e horários reais já liberados pelo Admin.", proximo: "Após reservar, mostrar assinatura agendada." },
  { id: "termos_agendados", etapa: "termsConfirmed", titulo: "Assinatura dos termos confirmada", resumo: "Exibir o compromisso real com data e horário cadastrados.", proximo: "Após confirmação dos termos e da quitação, iniciar a liberação cirúrgica." },
  { id: "prazo_cirurgia", etapa: "financialRelease", titulo: "Prazo de liberação cirúrgica", resumo: "Exibir o prazo real de 5 dias úteis (e ajustes) até a liberação.", proximo: "A agenda cirúrgica seguirá a liberação calculada e registrada." },
  { id: "agenda_cirurgia", etapa: "financialRelease", titulo: "Agenda cirúrgica liberada", resumo: "Exibir calendário cirúrgico real e datas com capacidade disponível.", proximo: "Após a reserva, mostrar cirurgia confirmada." },
  { id: "agenda_cirurgia_surgery", etapa: "surgeryConfirmed", titulo: "Escolher data da cirurgia", resumo: "Exibir o calendário cirúrgico existente, com regras de elegibilidade.", proximo: "Após reservar, mostrar a confirmação da cirurgia." },
  { id: "cirurgia", etapa: "surgeryConfirmed", titulo: "Cirurgia confirmada", resumo: "Exibir exclusivamente a data cirúrgica já registrada.", proximo: "Continuação das etapas reais de preparação e conclusão." },
] as const;

export type FluxoReal = (typeof FLUXOS_REAIS)[number]["id"];

/**
 * Prévia textual do próprio componente AgendaTab, para orientar a escolha
 * administrativa sem falar de "alteração de etapa" à cliente.
 * O texto dinâmico (parcelas, datas, prazo) é calculado na tela real.
 */
export const PREVIAS_CLIENTE_FLUXO = {
  percentual: { titulo: "Continue com suas parcelas", texto: "Cada pagamento confirmado aproxima você da próxima etapa.", elemento: "Resumo de parcelas pagas e acesso ao Financeiro" },
  elegivel: { titulo: "Você chegou lá! ✨", texto: "Você já confirmou as parcelas necessárias. Solicite a liberação financeira para iniciar o levantamento.", elemento: "Solicitação de liberação financeira existente" },
  levantamento: { titulo: "Levantamento em andamento", texto: "Nossa equipe financeira está conferindo o seu contrato. Assim que terminar, você recebe um aviso.", elemento: "Agenda bloqueada até a conferência do financeiro" },
  levantamento_prazo5: { titulo: "Conferência financeira em andamento", texto: "Nossa equipe está conferindo seu contrato. O prazo operacional para esta análise é de até 5 dias úteis.", elemento: "Prazo de análise de até 5 dias úteis e agenda bloqueada" },
  ajuste: { titulo: "Precisamos de um ajuste", texto: "O levantamento financeiro encontrou um ponto a corrigir. Veja a orientação e, se precisar, fale com a equipe.", elemento: "Orientação do financeiro e atendimento da equipe" },
  pagamento: { titulo: "Como vai quitar o saldo?", texto: "Seu levantamento foi aprovado! Escolha a forma de pagamento do saldo restante.", elemento: "Botão Escolher forma de pagamento" },
  custeio_analise: { titulo: "Confirmando seu pagamento", texto: "Recebemos a forma de pagamento escolhida. Assim que o financeiro confirmar, as datas serão liberadas.", elemento: "Acompanhamento da análise, sem liberar calendário antes da aprovação" },
  data: { titulo: "Escolha sua data", texto: "Toque em um dia disponível no calendário e escolha o horário da assinatura dos termos.", elemento: "Calendário original de datas e horários liberados pelo Admin" },
  termos_agendados: { titulo: "Seu horário está reservado", texto: "Na data agendada será realizada a assinatura dos termos e a quitação do saldo restante.", elemento: "Data, horário e saldo real da assinatura registrada" },
  prazo_cirurgia: { titulo: "Agenda cirúrgica em liberação", texto: "Com os termos assinados e a quitação confirmada, a agenda cirúrgica segue o prazo operacional.", elemento: "Prazo real de liberação da agenda cirúrgica" },
  agenda_cirurgia: { titulo: "Escolha a data da cirurgia", texto: "Sua agenda cirúrgica está liberada. Escolha um dia disponível no calendário.", elemento: "Calendário cirúrgico original, com disponibilidade e limite de crédito" },
  agenda_cirurgia_surgery: { titulo: "Escolha a data da cirurgia", texto: "Sua agenda cirúrgica está liberada. Escolha um dia disponível no calendário.", elemento: "Calendário cirúrgico original, com disponibilidade e limite de crédito" },
  cirurgia: { titulo: "Tudo confirmado 💕", texto: "Sua data cirúrgica está registrada. Acompanhe os preparativos para o grande dia.", elemento: "Data cirúrgica confirmada e preparativos existentes" },
} as const satisfies Record<FluxoReal, { titulo: string; texto: string; elemento: string }>;

export type FluxoContexto = {
  parcelasPagas: number;
  parcelasNecessarias: number;
  solicitacaoFinanceira: boolean;
  statusRevisaoFinanceira: "pendente" | "aprovada" | "recusada" | null;
  custeioEscolhido: boolean;
  custeioStatus?: string | null;
  agendaTermosLiberada: boolean;
  termosAtivos: boolean;
  assinaturaConfirmada: boolean;
  quitacaoConfirmada: boolean;
  agendaCirurgicaLiberada: boolean;
  cirurgiaAgendada: boolean;
};
export const fluxoValido = (v: unknown): v is FluxoReal => typeof v === "string" && FLUXOS_REAIS.some(f => f.id === v);
export function etapaDoFluxo(f: FluxoReal): EtapaAgenda {
  if (f === "prazo_cirurgia" || f === "agenda_cirurgia" || f === "agenda_cirurgia_surgery") return "termos_assinados";
  if (f === "levantamento_prazo5") return "levantamento";
  return f as EtapaAgenda;
}
export const obterFluxo = (id: FluxoReal) => FLUXOS_REAIS.find(x => x.id === id)!;

export function disponibilidadeFluxo(id: FluxoReal, x: FluxoContexto): string | null {
  switch(id) {
    case "percentual": return null;
    case "elegivel": return x.parcelasPagas < x.parcelasNecessarias ? "A elegibilidade por parcelas ainda não foi atingida." : x.solicitacaoFinanceira ? "Já existe solicitação de liberação registrada. Utilize a etapa de conferência do financeiro." : null;
    case "levantamento":
    case "levantamento_prazo5": return x.solicitacaoFinanceira && x.statusRevisaoFinanceira !== "aprovada" && x.statusRevisaoFinanceira !== "recusada" ? null : "É necessária uma solicitação de liberação em análise no financeiro.";
    case "ajuste": return x.statusRevisaoFinanceira === "recusada" ? null : "É necessário registrar a recusa ou ajuste real do levantamento.";
    case "pagamento": return x.statusRevisaoFinanceira !== "aprovada" ? "O levantamento precisa estar aprovado pelo financeiro." : x.custeioEscolhido ? "A forma de pagamento já está registrada. O formulário original não permite uma segunda escolha sem revisão financeira." : null;
    case "custeio_analise": return !x.custeioEscolhido ? "A cliente precisa ter escolhido uma forma de pagamento no processo original." : x.custeioStatus === "aprovada" ? "A forma de pagamento já foi confirmada. Escolha a etapa seguinte disponível." : null;
    case "data": return x.statusRevisaoFinanceira === "aprovada" && x.custeioEscolhido && x.agendaTermosLiberada && !x.termosAtivos && !x.cirurgiaAgendada ? null : "A aprovação, a escolha do custeio e a liberação real da agenda de termos são necessárias; não pode haver compromisso ativo.";
    case "termos_agendados": return x.termosAtivos ? null : "É necessário agendamento real dos termos com data e horário.";
    case "prazo_cirurgia": return x.assinaturaConfirmada && x.quitacaoConfirmada && !x.agendaCirurgicaLiberada && !x.cirurgiaAgendada ? null : "O prazo de cinco dias se aplica após assinatura e quitação, antes da liberação real da agenda cirúrgica.";
    case "agenda_cirurgia":
    case "agenda_cirurgia_surgery": return x.assinaturaConfirmada && x.quitacaoConfirmada && x.agendaCirurgicaLiberada && !x.cirurgiaAgendada ? null : "A agenda cirúrgica deve estar efetivamente liberada após assinatura e quitação, sem cirurgia já marcada.";
    case "cirurgia": return x.cirurgiaAgendada ? null : "Cadastre primeiro uma data cirúrgica real no painel.";
  }
}

/** Os modos antigos sem fluxo são ignorados no app. Não renderizar cartão genérico. */
export function podeMostrarFluxo(id: unknown, x: FluxoContexto): id is FluxoReal {
  return fluxoValido(id) && disponibilidadeFluxo(id, x) === null;
}

/** Retoma etapas subsequentes somente quando surgem novos fatos DEPOIS da intervenção.
 * Dados históricos anteriores continuam preservados, mas não pulam etapas.
 */
export function resolverProgressao(f: FluxoReal, em: string, eventos: {
  parcelasPagas: number; parcelasIniciais: number; parcelasNecessarias: number;
  solicitacaoEm?: string | null; revisaoStatus?: string | null; revisaoAtualizadaEm?: string | null;
  custeioAtualizadoEm?: string | null; custeioStatus?: string | null;
  termosCriadosEm?: string | null; assinaturaEm?: string | null; quitacaoEm?: string | null;
  liberacaoCirurgicaEm?: string | null; cirurgiaEscolhidaEm?: string | null; conclusaoEm?: string | null;
  agendaTermosLiberada: boolean;
}): FluxoReal | null {
  const depois=(data:string|null|undefined)=>Boolean(data && data > em);
  if(depois(eventos.conclusaoEm)) return null;
  let atual: FluxoReal=f;
  if (atual==="percentual" && eventos.parcelasPagas>eventos.parcelasIniciais
    && eventos.parcelasPagas>=eventos.parcelasNecessarias) atual="elegivel";
  if (atual==="elegivel" && depois(eventos.solicitacaoEm)) atual="levantamento";
  if ((atual==="levantamento" || atual==="levantamento_prazo5") && depois(eventos.revisaoAtualizadaEm)) {
    if (eventos.revisaoStatus==="aprovada") atual="pagamento";
    if (eventos.revisaoStatus==="recusada") atual="ajuste";
  }
  if (atual==="pagamento" && depois(eventos.custeioAtualizadoEm)) atual=eventos.agendaTermosLiberada ? "data" : "custeio_analise";
  if (atual==="custeio_analise" && depois(eventos.custeioAtualizadoEm)
      && eventos.custeioStatus==="aprovada" && eventos.agendaTermosLiberada) atual="data";
  if (atual==="data" && depois(eventos.termosCriadosEm)) atual="termos_agendados";
  if (atual==="termos_agendados" && depois(eventos.assinaturaEm) && depois(eventos.quitacaoEm)) atual="prazo_cirurgia";
  if (atual==="prazo_cirurgia" && depois(eventos.liberacaoCirurgicaEm)) atual="agenda_cirurgia";
  if ((atual==="agenda_cirurgia" || atual==="agenda_cirurgia_surgery") && depois(eventos.cirurgiaEscolhidaEm)) atual="cirurgia";
  return atual;
}

export function proximoMarcoDoFluxo(f: FluxoReal, dados: {
  solicitacaoFinanceira: boolean; parcelasPagas: number;
  statusRevisaoFinanceira: string | null; custeioId: string | null;
  agendamentoId: string | null; assinaturaConfirmada: boolean; quitacaoConfirmada: boolean;
  agendaCirurgicaLiberada: boolean; cirurgiaAgendada: boolean; cirurgiaData: string | null;
}): string {
  if (f === "percentual") return String(dados.parcelasPagas);
  if (f === "elegivel") return String(dados.solicitacaoFinanceira);
  if (f === "levantamento" || f === "levantamento_prazo5" || f === "ajuste") return String(dados.statusRevisaoFinanceira);
  if (f === "pagamento" || f === "custeio_analise") return String(dados.custeioId);
  if (f === "data") return String(dados.agendamentoId);
  if (f === "termos_agendados") return String(dados.assinaturaConfirmada && dados.quitacaoConfirmada);
  if (f === "prazo_cirurgia") return String(dados.agendaCirurgicaLiberada);
  if (f === "agenda_cirurgia" || f === "agenda_cirurgia_surgery") return String(dados.cirurgiaData);
  return String(dados.cirurgiaAgendada);
}

/** O cartão manual cede aos marcos seguintes. Dados anteriores não fazem a cliente 'saltar' etapas. */
export function fluxoEfetivo(f: FluxoReal | null | undefined, marcoInicial: string | null | undefined, marcoAtual: string): FluxoReal | null {
  if (!f || !fluxoValido(f) || marcoInicial == null) return null;
  if (f === "percentual") return Number(marcoAtual) > Number(marcoInicial) ? "elegivel" : f;
  return marcoAtual !== marcoInicial ? null : f;
}
