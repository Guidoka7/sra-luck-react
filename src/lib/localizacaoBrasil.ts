/** Referências territoriais do cadastro. RA não é município (DF = Brasília). */
export const UFS_BR_CADASTRO = [
 ["AC","Acre"],["AL","Alagoas"],["AP","Amapá"],["AM","Amazonas"],["BA","Bahia"],
 ["CE","Ceará"],["DF","Distrito Federal"],["ES","Espírito Santo"],["GO","Goiás"],
 ["MA","Maranhão"],["MT","Mato Grosso"],["MS","Mato Grosso do Sul"],["MG","Minas Gerais"],
 ["PA","Pará"],["PB","Paraíba"],["PR","Paraná"],["PE","Pernambuco"],["PI","Piauí"],
 ["RJ","Rio de Janeiro"],["RN","Rio Grande do Norte"],["RS","Rio Grande do Sul"],
 ["RO","Rondônia"],["RR","Roraima"],["SC","Santa Catarina"],["SP","São Paulo"],
 ["SE","Sergipe"],["TO","Tocantins"],
] as const;
export const REGIOES_ADMINISTRATIVAS_DF = [
 "Plano Piloto","Gama","Taguatinga","Brazlândia","Sobradinho","Planaltina",
 "Paranoá","Núcleo Bandeirante","Ceilândia","Guará","Cruzeiro","Samambaia",
 "Santa Maria","São Sebastião","Recanto das Emas","Lago Sul","Riacho Fundo",
 "Lago Norte","Candangolândia","Águas Claras","Riacho Fundo II",
 "Sudoeste/Octogonal","Varjão","Park Way","SCIA/Estrutural","Sobradinho II",
 "Jardim Botânico","Itapoã","SIA","Vicente Pires","Fercal",
 "Sol Nascente e Pôr do Sol","Arniqueira","Arapoanga","Água Quente",
] as const;
/** Só normaliza chaves de comparação; nunca substitui a grafia armazenada. */
export function chaveLocalizacao(valor: string | null | undefined): string {
 return String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR");
}
