import type {Boleto,LogAlteracao} from "../../types/database";
const protegida=(p:Pick<Boleto,"status">)=>p.status==="pago"||p.status==="pendente_confirmacao";
const inteiroPositivo=(v:unknown):number|null=>{
 const n=Number(v);return Number.isInteger(n)&&n>0?n:null;
};
/** Prévia no frontend. O total definitivo é calculado na RPC com bloqueio de linhas. */
export function simularNovoParcelamento(boletos:readonly Pick<Boleto,"status">[],novas:number){
 const protegidas=boletos.filter(protegida).length;
 return Number.isInteger(novas)&&novas>=1&&protegidas+novas<=240?{protegidas,total:protegidas+novas}:null;
}
/** Resumo baseado em registros auditados, sem regravar histórico financeiro. */
export function resumoParcelamento(boletos:readonly Boleto[],historico:readonly LogAlteracao[]){
 const totalAtual=boletos[0]?.total_parcelas??boletos.length;
 const eventos=[...historico].sort((a,b)=>a.created_at.localeCompare(b.created_at));
 const criacao=eventos.find(e=>e.acao==="criou_plano_financeiro"||e.acao==="gerou_parcelas");
 const ajustes=eventos.filter(e=>e.acao==="ajustou_plano_financeiro");
 const ultimo=ajustes.at(-1);
 const inicial=inteiroPositivo(criacao?.detalhes?.quantidade_parcelas) ??
  inteiroPositivo(ajustes[0]?.detalhes?.quantidade_anterior) ?? totalAtual;
 const proxima=boletos.find(p=>!protegida(p))??null;
 const protegidas=boletos.filter(protegida).length;
 const novoParcelamento=inteiroPositivo(ultimo?.detalhes?.novo_parcelamento)??Math.max(0,totalAtual-protegidas);
 return {atualizado:ajustes.length>0,parcelasOriginais:inicial,novoParcelamento,totalAtual,protegidas,
  proxima,valorAtualizado:proxima?.valor??null};
}
