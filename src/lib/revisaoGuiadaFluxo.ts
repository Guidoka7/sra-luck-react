import type { FluxoReal } from "./fluxoEtapa";

/** Uma pendência só fica concluída quando há fato persistido no processo.
 * Nenhum passo deste plano converte uma declaração em pagamento ou assinatura.
 */
export type PendenciaFluxo =
  | "parcelas" | "solicitacao" | "levantamento" | "custeio"
  | "termos" | "previsao" | "comparecimento" | "quitacao"
  | "liberacao_cirurgica" | "cirurgia";

export interface FatosFluxo {
  parcelasPagas: number;
  parcelasNecessarias: number;
  solicitacaoFinanceira: boolean;
  statusRevisaoFinanceira: "pendente" | "aprovada" | "recusada" | null;
  custeioEscolhido: boolean;
  agendaTermosLiberada?: boolean;
  termosAtivos: boolean;
  assinaturaConfirmada: boolean;
  quitacaoConfirmada: boolean;
  agendaCirurgicaLiberada: boolean;
  cirurgiaAgendada: boolean;
  previsaoConfirmada?: boolean;
}
export const NOMES_PENDENCIA: Record<PendenciaFluxo,string> = {
  parcelas:"Parcelas e elegibilidade financeira",
  solicitacao:"Solicitação de liberação financeira",
  levantamento:"Conferência e aprovação do levantamento",
  custeio:"Forma de quitação do saldo restante",
  termos:"Data e horário de assinatura dos termos",
  previsao:"Previsão cirúrgica",
  comparecimento:"Comparecimento e assinatura dos termos",
  quitacao:"Quitação efetiva do saldo restante",
  liberacao_cirurgica:"Liberação real da agenda cirúrgica",
  cirurgia:"Data e horário da cirurgia",
};
const ORDEM: PendenciaFluxo[] = [
  "parcelas","solicitacao","levantamento","custeio","termos",
  "previsao","comparecimento","quitacao","liberacao_cirurgica","cirurgia",
];
const CORTE: Record<FluxoReal, number> = {
  percentual: -1, elegivel:0,
  levantamento:1, levantamento_prazo5:1, ajuste:1,
  pagamento:2, custeio_analise:3,
  data:3, termos_agendados:4,
  prazo_cirurgia:7, agenda_cirurgia:8, agenda_cirurgia_surgery:8,
  cirurgia:9,
};
/** As etapas de espera nunca exigem que um fato futuro já tenha ocorrido. */
export function pendenciasParaFluxo(fluxo: FluxoReal, x: FatosFluxo) {
  return ORDEM.slice(0,CORTE[fluxo]+1).map(id=>({
    id,
    titulo:NOMES_PENDENCIA[id],
    concluida:
      id==="parcelas" ? x.parcelasPagas>=x.parcelasNecessarias
      : id==="solicitacao" ? x.solicitacaoFinanceira
      : id==="levantamento" ? x.statusRevisaoFinanceira==="aprovada"
      : id==="custeio" ? x.custeioEscolhido
      : id==="termos" ? x.termosAtivos || x.assinaturaConfirmada
      : id==="previsao" ? Boolean(x.previsaoConfirmada)
      : id==="comparecimento" ? x.assinaturaConfirmada
      : id==="quitacao" ? x.quitacaoConfirmada
      : id==="liberacao_cirurgica" ? x.agendaCirurgicaLiberada
      : x.cirurgiaAgendada,
  }));
}
export type AgendaAlvo = "nenhuma" | "termos" | "cirurgia";
export function agendaDoFluxo(fluxo: FluxoReal, x: FatosFluxo): {
  alvo:AgendaAlvo; liberada:boolean; motivo:string; podeMostrar:boolean;
} {
  const corte=CORTE[fluxo];
  if(corte<3) return {alvo:"termos",liberada:false,motivo:"Agenda de termos bloqueada até aprovação financeira e definição do custeio.",podeMostrar:true};
  if(corte<=4) {
    const liberada=x.statusRevisaoFinanceira==="aprovada" && x.custeioEscolhido && ("agendaTermosLiberada" in x ? x.agendaTermosLiberada === true : false) && !x.termosAtivos;
    return {alvo:"termos",liberada,motivo:liberada?"Datas de assinatura autorizadas pela configuração original.":"Agenda dos termos bloqueada até a confirmação financeira.",podeMostrar:true};
  }
  const liberada=x.assinaturaConfirmada && x.quitacaoConfirmada && x.agendaCirurgicaLiberada && !x.cirurgiaAgendada;
  return {alvo:"cirurgia",liberada,motivo:liberada?"Datas cirúrgicas autorizadas pela liberação real.":"Agenda cirúrgica bloqueada até confirmação de assinatura, quitação e liberação.",podeMostrar:true};
}
