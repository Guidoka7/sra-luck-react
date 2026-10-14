import { describe,it,expect } from "vitest";
import { filtrarOpcoesLocalizacao } from "./filtrarOpcoesLocalizacao";
import { municipiosDoEstado } from "@/features/marketing/marketing-state-city-data";
import { LOCALIDADES_ORIGEM_DF, localidadeDfParaCampos, REGIOES_ADMINISTRATIVAS_DF, UFS_BR_CADASTRO } from "./localizacaoBrasil";
describe("opções de localidade previamente carregadas",()=>{
 it("apresenta todas as cidades da UF sem digitar ou depender do IBGE manual",()=>{
  expect(UFS_BR_CADASTRO).toHaveLength(27);
  expect(municipiosDoEstado("DF").map(x=>x.nome)).toEqual(["Brasília"]);
  const cidadesSP=municipiosDoEstado("SP").map(x=>x.nome);
  expect(cidadesSP.length).toBe(645);
  expect(filtrarOpcoesLocalizacao(cidadesSP,"")).toHaveLength(645);
  expect(filtrarOpcoesLocalizacao(cidadesSP,"sao paulo")).toContain("São Paulo");
 });
 it("seleciona localidades do DF no campo de cidade e salva os campos corretamente",()=>{
  expect(LOCALIDADES_ORIGEM_DF).toHaveLength(36);
  expect(filtrarOpcoesLocalizacao(LOCALIDADES_ORIGEM_DF,"")).toHaveLength(36);
  expect(filtrarOpcoesLocalizacao(LOCALIDADES_ORIGEM_DF,"tagu")).toContain("Taguatinga");
  expect(filtrarOpcoesLocalizacao(LOCALIDADES_ORIGEM_DF,"aguas claras")).toContain("Águas Claras");
  expect(localidadeDfParaCampos("Águas Claras")).toEqual({cidade:"Brasília",regiao:"Águas Claras",municipioIbge:"5300108"});
  expect(localidadeDfParaCampos("Plano Piloto")).toEqual({cidade:"Brasília",regiao:"Plano Piloto",municipioIbge:"5300108"});
  expect(localidadeDfParaCampos("Brasília")).toEqual({cidade:"Brasília",regiao:"",municipioIbge:"5300108"});
  expect(localidadeDfParaCampos("inventada")).toBeNull();
 });
 it("mostra todas as 35 RAs do DF ao clicar e filtra sem acentos",()=>{
  expect(REGIOES_ADMINISTRATIVAS_DF).toHaveLength(35);
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"")).toHaveLength(35);
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"aguas")).toContain("Águas Claras");
  expect(filtrarOpcoesLocalizacao(REGIOES_ADMINISTRATIVAS_DF,"agua quente")).toContain("Água Quente");
 });
});
