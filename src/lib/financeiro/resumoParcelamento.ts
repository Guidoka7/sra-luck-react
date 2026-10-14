import type {Boleto,LogAlteracao} from "../../types/database";
const protegida=(p:Pick<Boleto,"status">)=>p.status==="pago"||p.status==="pendente_confirmacao";
const inteiroPositivo=(v:unknown):number|null=>{
 const n=Number(v);return Number.isInteger(n)&&n>0?n:null;
};
/**
 * Contrato RENEGOCIADO: histórico pago não entra na numeração do novo ciclo.
 * 4 pagas antigas + escolha de 60 -> novo contrato 1/60...60/60.
 * Prévia apenas conceitual; a execução depende de RPC versionada homologada.
 */
export function simularNovoParcelamento(boletos:readonly Pick<Boleto,"status">[],novas:number){
 const pagasHistoricas=boletos.filter(protegida).length;
 return Number.isInteger(novas)&&novas>=1&&novas<=240
  ?{pagasHistoricas,novoTotal:novas,primeiraParcela:`1/${novas}`,ultimaParcela:`${novas}/${novas}`}
  :null;
}
/** Resumo baseado em registros auditados, sem regravar histórico financeiro. */
export function resumoParcelamento(boletos:readonly Boleto[],historico:readonly LogAlteracao[]){
 const totalAtual=boletos[0]?.total_parcelas??boletos.length;
 const eventos=[...historico].sort((a,b)=>a.created_at.localeCompare(b.created_at));
 const criacao=eventos.find(e=>e.acao==="criou_plano_financeiro"||e.acao==="gerou_parcelas");
 const ajustes=eventos.filter(e=>e.acao==="ajustou_plano_financeiro");
 const renegociacoes=eventos.filter(e=>e.acao==="renegociou_contrato_financeiro");
 const ultimo=ajustes.at(-1);
 const ultimoNovo=renegociacoes.at(-1);
 const inicial=inteiroPositivo(criacao?.detalhes?.quantidade_parcelas) ??
  inteiroPositivo(ajustes[0]?.detalhes?.quantidade_anterior) ?? totalAtual;
 const proxima=boletos.find(p=>!protegida(p))??null;
 const protegidas=boletos.filter(protegida).length;
 // Logs da versão antiga "novo_parcelamento" podem representar soma incorreta.
 // Não inferir que existe um novo contrato a partir desse campo.
 const novoParcelamento=inteiroPositivo(ultimoNovo?.detalhes?.novo_total)??inteiroPositivo(ultimo?.detalhes?.novo_contrato_total)??totalAtual;
 const ajusteLegadoComSoma = Boolean(
  ultimo?.detalhes?.novo_parcelamento &&
  Number(ultimo?.detalhes?.quantidade_parcelas) === Number(ultimo?.detalhes?.parcelas_preservadas) + Number(ultimo?.detalhes?.novo_parcelamento)
 );
 return {atualizado:ajustes.length>0||renegociacoes.length>0,parcelasOriginais:inicial,novoParcelamento,totalAtual,protegidas,
  proxima,valorAtualizado:proxima?.valor??null,ajusteLegadoComSoma};
}
