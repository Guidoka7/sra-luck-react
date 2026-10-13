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


/** No DF, apenas Brasília possui código municipal IBGE; as RAs são localidades. */
export const LOCALIDADES_ORIGEM_DF: readonly string[] = ["Brasília", ...REGIOES_ADMINISTRATIVAS_DF];
export function localidadeDfParaCampos(nome: string):
 {cidade: "Brasília"; regiao: string; municipioIbge: "5300108"} | null {
 const chave=chaveLocalizacao(nome);
 if(chave==="brasilia")return {cidade:"Brasília",regiao:"",municipioIbge:"5300108"};
 const regiao=REGIOES_ADMINISTRATIVAS_DF.find(ra=>chaveLocalizacao(ra)===chave);
 return regiao?{cidade:"Brasília",regiao,municipioIbge:"5300108"}:null;
}
