import municipalityNames from "../src/features/marketing/brazil-municipalities.json";
export type ModalidadeVenda = "online" | "presencial";
const UF_IBGE:Record<string,string>={AC:"12",AL:"27",AM:"13",AP:"16",BA:"29",CE:"23",DF:"53",ES:"32",GO:"52",MA:"21",MG:"31",MS:"50",MT:"51",PA:"15",PB:"25",PE:"26",PI:"22",PR:"41",RJ:"33",RN:"24",RO:"11",RR:"14",RS:"43",SC:"42",SE:"28",SP:"35",TO:"17"};
const NOMES:Record<string,string>=municipalityNames;
/** Campo Tipo da Venda recebido do CRM: não supor modalidade a partir de plano de pagamento. */
export function modalidadeCrm(valor:unknown):ModalidadeVenda|null {
 const norm=String(valor??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
 if(/^(online|on-line|venda online|venda on-line|digital|venda digital)$/.test(norm))return "online";
 if(/^(presencial|venda presencial|na unidade|unidade fisica)$/.test(norm))return "presencial";
 return null;
}
export function modalidadeEditavel(valor:unknown):ModalidadeVenda|null|"invalida"{
 if(valor==null||valor==="")return null;
 return valor==="online"||valor==="presencial"?valor:"invalida";
}
export function territorialPatch(body:Record<string,unknown>):
 {patch:Record<string,string|null>}|{erro:string}{
 const keys=["ufOrigem","municipioIbge","cidadeOrigem"];
 if(!keys.some(k=>body[k]!==undefined))return {patch:{}};
 const uf=String(body.ufOrigem??"").trim().toUpperCase();
 const municipio=String(body.municipioIbge??"").trim();
 // Selecionar somente UF permite mapear o estado sem atribuir uma cidade fictícia.
 if(!uf&&!municipio)return {patch:{uf_origem:null,municipio_ibge:null,cidade_origem:null}};
 if(!UF_IBGE[uf])return {erro:"Selecione uma UF válida."};
 if(!municipio)return {patch:{uf_origem:uf,municipio_ibge:null,cidade_origem:null}};
 if(!/^\d{7}$/.test(municipio)||!municipio.startsWith(UF_IBGE[uf])||!NOMES[municipio])
  return {erro:"Selecione um município IBGE pertencente à UF escolhida."};
 // Município/cidade sempre derivado do cadastro IBGE; texto arbitrário não é aceito.
 return {patch:{uf_origem:uf,municipio_ibge:municipio,cidade_origem:NOMES[municipio]}};
}
