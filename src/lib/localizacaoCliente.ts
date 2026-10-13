import nomesMunicipios from "../features/marketing/brazil-municipalities.json";

/** Catálogo de municípios já versionado no projeto. Não depende de rede nem exige digitar IBGE. */
export const UFS_BRASIL = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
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

const prefixos: Record<string,string> = {
  AC:"12",AL:"27",AM:"13",AP:"16",BA:"29",CE:"23",DF:"53",ES:"32",
  GO:"52",MA:"21",MG:"31",MS:"50",MT:"51",PA:"15",PB:"25",PE:"26",
  PI:"22",RJ:"33",RN:"24",RO:"11",RR:"14",RS:"43",SC:"42",SE:"28",
  SP:"35",TO:"17",
};
export type Municipio = { municipioId: string; nome: string; uf: string };
export const chaveLocal = (valor: string | null | undefined) =>
  String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR");

const catalogo = new Map<string,Municipio[]>();
export function municipiosDaUf(uf: string): readonly Municipio[] {
  if (!prefixos[uf]) return [];
  const anterior = catalogo.get(uf);
  if (anterior) return anterior;
  const prefixo = prefixos[uf];
  const lista = Object.entries(nomesMunicipios as Record<string,string>)
    .filter(([id]) => id.startsWith(prefixo))
    .map(([municipioId,nome]) => ({municipioId,nome,uf}))
    .sort((a,b) => a.nome.localeCompare(b.nome,"pt-BR"));
  catalogo.set(uf,lista);
  return lista;
}
export function municipioDaUf(uf: string, cidade: string): Municipio | undefined {
  const alvo = chaveLocal(cidade);
  return alvo ? municipiosDaUf(uf).find(x => chaveLocal(x.nome) === alvo) : undefined;
}
export function regiaoAdministrativaValida(uf: string, regiao: string): boolean {
  return uf !== "DF" || !regiao.trim() ||
    REGIOES_ADMINISTRATIVAS_DF.some(x => chaveLocal(x) === chaveLocal(regiao));
}
