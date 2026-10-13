import { chaveLocalizacao } from "./localizacaoBrasil";
/** Pesquisa sobre TODO o catálogo da UF, incluindo grafias com acento. */
export function filtrarOpcoesLocalizacao(opcoes:readonly string[],texto:string):string[]{
 const chave=chaveLocalizacao(texto);
 return chave?opcoes.filter(s=>chaveLocalizacao(s).includes(chave)):[...opcoes];
}
