import type { EtapaOperacional } from "./etapaOperacional";
import type { EtapaAgenda } from "@/components/cliente/agenda/agendaEtapa";

/** Exatamente os cartões e componentes já existentes na Agenda da cliente. */
export const FLUXOS_REAIS = [
  { id: "percentual", etapa: "preEligibility", titulo: "Pagando parcelas", resumo: "Exibir parcelas pagas e o acesso ao Financeiro.", proximo: "Após a elegibilidade, solicitar liberação financeira." },
  { id: "elegivel", etapa: "preEligibility", titulo: "Solicitar liberação financeira", resumo: "Exibir a solicitação de liberação já existente no aplicativo.", proximo: "Após a solicitação, o levantamento seguirá para conferência." },
  { id: "levantamento", etapa: "financialReview", titulo: "Conferência do financeiro", resumo: "Mostrar levantamento em andamento e manter a agenda bloqueada.", proximo: "Após aprovação real, apresentar escolha do pagamento." },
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
export type FluxoContexto = {
  parcelasPagas: number;
  parcelasNecessarias: number;
  solicitacaoFinanceira: boolean;
  statusRevisaoFinanceira: "pendente" | "aprovada" | "recusada" | null;
  custeioEscolhido: boolean;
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
  return f as EtapaAgenda;
}
export const obterFluxo = (id: FluxoReal) => FLUXOS_REAIS.find(x => x.id === id)!;

export function disponibilidadeFluxo(id: FluxoReal, x: FluxoContexto): string | null {
  switch(id) {
    case "percentual": return null;
    case "elegivel": return x.parcelasPagas >= x.parcelasNecessarias ? null : "A elegibilidade por parcelas ainda não foi atingida.";
    case "levantamento": return x.solicitacaoFinanceira && x.statusRevisaoFinanceira !== "aprovada" && x.statusRevisaoFinanceira !== "recusada" ? null : "É necessária uma solicitação de liberação em análise no financeiro.";
    case "ajuste": return x.statusRevisaoFinanceira === "recusada" ? null : "É necessário registrar a recusa ou ajuste real do levantamento.";
    case "pagamento": return x.statusRevisaoFinanceira === "aprovada" ? null : "O levantamento precisa estar aprovado pelo financeiro.";
    case "custeio_analise": return x.custeioEscolhido ? null : "A cliente precisa ter escolhido uma forma de pagamento no processo original.";
    case "data": return x.statusRevisaoFinanceira === "aprovada" && x.custeioEscolhido && x.agendaTermosLiberada && !x.termosAtivos && !x.cirurgiaAgendada ? null : "A aprovação, a escolha do custeio e a liberação real da agenda de termos são necessárias; não pode haver compromisso ativo.";
    case "termos_agendados": return x.termosAtivos ? null : "É necessário agendamento real dos termos com data e horário.";
    case "prazo_cirurgia": return x.assinaturaConfirmada && x.quitacaoConfirmada ? null : "A assinatura e a quitação precisam estar realmente confirmadas.";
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
  const etapas: FluxoReal[]=["percentual","elegivel","levantamento","ajuste","pagamento","custeio_analise","data","termos_agendados","prazo_cirurgia","agenda_cirurgia","cirurgia"];
  const indice= f==="agenda_cirurgia_surgery" ? 9 : etapas.indexOf(f);
  let atual: FluxoReal=f;
  const avanca=(id:FluxoReal, quando:boolean)=>{if(quando && etapas.indexOf(id)>indice) atual=id;};
  if (f==="percentual" && eventos.parcelasPagas>eventos.parcelasIniciais
    && eventos.parcelasPagas>=eventos.parcelasNecessarias) atual="elegivel";
  avanca("levantamento",depois(eventos.solicitacaoEm));
  avanca("pagamento",depois(eventos.revisaoAtualizadaEm) && eventos.revisaoStatus==="aprovada");
  avanca("ajuste",depois(eventos.revisaoAtualizadaEm) && eventos.revisaoStatus==="recusada");
  avanca("custeio_analise",depois(eventos.custeioAtualizadoEm));
  avanca("data",depois(eventos.custeioAtualizadoEm) && eventos.agendaTermosLiberada);
  avanca("termos_agendados",depois(eventos.termosCriadosEm));
  avanca("prazo_cirurgia",depois(eventos.assinaturaEm) && depois(eventos.quitacaoEm));
  avanca("agenda_cirurgia",depois(eventos.liberacaoCirurgicaEm));
  avanca("cirurgia",depois(eventos.cirurgiaEscolhidaEm));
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
  if (f === "levantamento" || f === "ajuste") return String(dados.statusRevisaoFinanceira);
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
