import { describe,it,expect } from "vitest";
import { filtrarOpcoesLocalizacao } from "./filtrarOpcoesLocalizacao";
import { municipiosDoEstado } from "@/features/marketing/marketing-state-city-data";
import { REGIOES_ADMINISTRATIVAS_DF, UFS_BR_CADASTRO } from "./localizacaoBrasil";
describe("opções de localidade previamente carregadas",()=>{
 it("apresenta todas as cidades da UF sem digitar ou depender do IBGE manual",()=>{
  expect(UFS_BR_CADASTRO).toHaveLength(27);
  expect(municipiosDoEstado("DF").map(x=>x.nome)).toEqual(["Brasília"]);
  const cidadesSP=municipiosDoEstado("SP").map(x=>x.nome);
  expect(cidadesSP.length).toBe(645);
  expect(filtrarOpcoesLocalizacao(cidadesSP,"")).toHaveLength(645);
  expect(filtrarOpcoesLocalizacao(cidadesSP,"sao paulo")).toContain("São Paulo");
 });
 it("mostra todas as 35 RAs do DF ao clicar e filtra sem acentos",()=>{
  expect(REGIOES_ADMINISTRATIVAS_DF).toHaveLength(35);
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"")).toHaveLength(35);
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"aguas")).toContain("Águas Claras");
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"agua quente")).toContain("Água Quente");
 });
});
