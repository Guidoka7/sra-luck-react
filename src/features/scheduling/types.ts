import type { DirecionamentoEtapa } from "@/lib/etapaOperacional";
export type EstagioCentral = "preEligibility" | "financialReview" | "termsConfirmed" | "financialRelease" | "surgeryConfirmed";
export type EstagioDrawer = EstagioCentral | "concluido";

export type StatusComparecimento = "pendente" | "compareceu" | "nao_compareceu";
export type StatusQuitacao = "pendente" | "paga" | "nao_realizada";

export interface CartaoCliente {
  id: string;
  /** Etapa da fila após eventual direcionamento pela equipe. */
  etapaOperacional?: DirecionamentoEtapa | null;
  /** Etapa derivada exclusivamente dos fatos registrados. */
  etapaCalculada?: EstagioDrawer;
  nome: string;
  cpf: string | null;
  procedimento: string | null;
  cartaDeCredito: number;
  totalParcelas: number;
  parcelasPagas: number;
  parcelasFaltantes: number;
  agendamentoId: string | null;
  dataTermos: string | null;
  horarioTermos: string | null;
  termosResponsavel: string | null;
  comparecimentoStatus: StatusComparecimento;
  quitacaoStatus: StatusQuitacao;
  previsaoCirurgia: string | null;
  previsaoConfirmadaEm: string | null;
  agendaCirurgicaLiberadaEm: string | null;
  dataCirurgia: string | null;
  pagamentoCirurgiaConfirmadoEm: string | null;
  prazoCirurgico?: string | null;
  liberacaoFinanceiraSolicitadaEm?: string | null;
  // Campos somente leitura (já persistidos) usados pela Central V46.
  parcelasNecessarias: number;
  percentualRegra: number;
  statusCirurgia: string | null;
  custeioStatus: "pendente" | "em_analise" | "aprovada" | "recusada" | null;
  custeioForma: string | null;
  custeioSaldo: number | null;
  statusRevisaoFinanceira: "pendente" | "aprovada" | "recusada" | null;
  financeiroConfirmadoEm: string | null;
  custeioConfirmadoEm: string | null;
  proximaParcelaEm: string | null;
  termosAssinadosEm: string | null;
  comparecimentoEm: string | null;
  quitacaoEm: string | null;
  prazoAjusteDias: number;
  agendaCirurgicaLiberadaManualmente: boolean;
  horarioCirurgia: string | null;
  cirurgiaEscolhidaEm: string | null;
  processoConcluidoEm: string | null;
  /** Último agendamento de termos cancelado por ausência ou saldo não quitado (só na etapa de levantamento). */
  retornoTermos?: { agendamentoId: string; motivo: "ausencia" | "sem_quitacao"; em: string; dataTermos: string | null } | null;
}

export interface DisponibilidadeDatas { datas: number; vagas: number; proxima: string | null }

export interface VisaoGeralResponse {
  hoje: string;
  filas: Record<EstagioCentral, CartaoCliente[]>;
  /** Datas futuras abertas com vaga; null quando a leitura de apoio falhou. */
  disponibilidade?: { termos: DisponibilidadeDatas; cirurgia: DisponibilidadeDatas } | null;
}

export interface DiaCalendario {
  id: string;
  data: string;
  vagasTotais: number;
  status: "disponivel" | "bloqueado";
  vagasOcupadas: number;
  /** Só para datas de assinatura dos termos. */
  horariosLiberados?: string[];
  horariosOcupados?: Record<string, number>;
}

export interface ProximaAssinatura {
  agendamentoId: string;
  clienteId: string;
  nome: string;
  cpf: string | null;
  procedimento: string | null;
  data: string;
  horario: string | null;
  responsavel: string | null;
}

export interface AgendaTermosResponse {
  ano: number;
  mes: number;
  /** Sem a migration de horários, o calendário é exibido somente para consulta. */
  configuracaoHorariosPendente?: boolean;
  calendario: DiaCalendario[];
  proximasAssinaturas: ProximaAssinatura[];
}

export interface ItemMapaCirurgico {
  agendamentoId: string;
  clienteId: string;
  nome: string;
  procedimento: string | null;
  data: string;
  horario: string | null;
  cartaDeCredito: number;
  quitada: boolean;
  processoConcluido: boolean;
  pagamentoConfirmadoEm: string | null;
}

export interface AgendaCirurgiaResponse {
  ano: number;
  mes: number;
  calendario: DiaCalendario[];
  mapaCirurgico: ItemMapaCirurgico[];
  tetoMensal: number;
  comprometidoMensal: number;
}

export type ContextoDrawer = "termos" | "financeiro" | "cirurgia" | null;
