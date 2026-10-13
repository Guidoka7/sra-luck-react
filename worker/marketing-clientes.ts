import { montarTerritorioVendas } from "./marketing-territorio";

/** Uma cliente manualmente cadastrada não é uma negociação CRM.
 * Mapeia somente cadastros reais, com período de cadastro e modalidade validada,
 * e mantém as métricas de contratos completamente separadas.
 */
export type ClienteMapaTerritorial = {
 id:string;nome_completo:string;created_at:string;uf_origem:string|null;municipio_ibge:string|null;
 modalidade_venda:string|null;ativo:boolean|null;
};
export function montarTerritorioClientes(ano:number,clientes:readonly ClienteMapaTerritorial[]){
 const ativos=clientes.filter(c=>c.ativo!==false);
 const marcadores=ativos.map(c=>({
   id:c.id,cliente_id:null,nome_completo:c.nome_completo,data_venda:c.created_at,
   tipo_agendamento_crm:c.modalidade_venda,modalidade_venda_manual:null,
   uf_origem:c.uf_origem,municipio_ibge:c.municipio_ibge
 }));
 // Reutiliza exclusivamente a agregação geográfica; nenhuma venda é gerada ou persistida.
 const dados=montarTerritorioVendas(ano,marcadores,[]);
 return {
   mapa:{...dados.mapa,tipoRegistro:"clientes" as const},
   relatorio:{...dados.relatorio,tipoRegistro:"clientes" as const}
 };
}
