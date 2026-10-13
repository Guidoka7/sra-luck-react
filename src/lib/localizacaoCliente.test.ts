import { describe,expect,it } from "vitest";
import { UFS_BRASIL, REGIOES_ADMINISTRATIVAS_DF, municipiosDaUf, municipioDaUf,regiaoAdministrativaValida,chaveLocal } from "./localizacaoCliente";

describe("catálogo geográfico do cadastro",()=>{
 it("possui as 27 UFs sem repetição e a lista oficial de 35 regiões administrativas",()=>{
  expect(new Set(UFS_BRASIL).size).toBe(27);
  expect(new Set(REGIOES_ADMINISTRATIVAS_DF).size).toBe(35);
 });
 it("restringe os municípios à UF e aceita buscas sem acentos",()=>{
  expect(municipiosDaUf("DF").map(c=>c.nome)).toContain("Brasília");
  expect(municipiosDaUf("DF")).toHaveLength(1);
  expect(municipioDaUf("DF","Brasilia")?.municipioId).toBe("5300108");
  expect(municipioDaUf("SP","Brasília")).toBeUndefined();
  expect(municipiosDaUf("XX")).toEqual([]);
 });
 it("aceita bairros em outros estados mas não regiões administrativas inexistentes no DF",()=>{
  expect(regiaoAdministrativaValida("DF","Águas Claras")).toBe(true);
  expect(regiaoAdministrativaValida("DF","Agua Quente")).toBe(true);
  expect(regiaoAdministrativaValida("DF","Região inventada")).toBe(false);
  expect(regiaoAdministrativaValida("SP","Bela Vista")).toBe(true);
  expect(chaveLocal("  São    Paulo ")).toBe("sao paulo");
 });
});
