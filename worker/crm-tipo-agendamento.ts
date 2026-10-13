import { modalidadeCrm, type ModalidadeVenda } from "./cliente-territorio";

/** RD Station CRM v2: campo personalizado "Tipo de agendamento (Presencial ou Online)".
 * Não equivale ao campo "tipo_venda" (modalidade comercial/contrato) nem à forma de pagamento.
 * O valor original permanece preservado no rd_snapshot.
 */
export const TIPO_AGENDAMENTO_RD_SLUG="tipo-de-agendamento-presencial-ou-online";
export function tipoAgendamentoCrmDoDeal(deal:unknown):ModalidadeVenda|null {
 if(!deal||typeof deal!=="object")return null;
 const cf=(deal as {custom_fields?:unknown}).custom_fields;
 let raw:unknown;
 if(cf&&typeof cf==="object"&&!Array.isArray(cf)){
  raw=(cf as Record<string,unknown>)[TIPO_AGENDAMENTO_RD_SLUG];
 } else if(Array.isArray(cf)){
  const row=cf.find(x=>x&&typeof x==="object"&&(
   (x as {slug?:unknown}).slug===TIPO_AGENDAMENTO_RD_SLUG||
   (x as {custom_field?:{slug?:unknown}}).custom_field?.slug===TIPO_AGENDAMENTO_RD_SLUG
  ));
  raw=row?.value;
 }
 // Múltiplas opções ou objetos inesperados não devem ser classificados por adivinhação.
 if(Array.isArray(raw))raw=raw.length===1?raw[0]:null;
 if(typeof raw!=="string")return null;
 return modalidadeCrm(raw);
}
