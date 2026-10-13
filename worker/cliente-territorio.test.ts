import {describe,it,expect} from "vitest";
import { modalidadeCrm,modalidadeEditavel,territorialPatch } from "./cliente-territorio";
describe("origem territorial de cliente",()=>{
 it("normaliza apenas modalidades explícitas do CRM",()=>{
  expect(modalidadeCrm("Venda Online")).toBe("online");
  expect(modalidadeCrm("PRESENCIAL")).toBe("presencial");
  expect(modalidadeCrm("100% boleto")).toBeNull();
  expect(modalidadeEditavel("virtual")).toBe("invalida");
 });
 it("confere UF e município IBGE antes de salvar",()=>{
  expect(territorialPatch({ufOrigem:"DF",municipioIbge:"5300108"})).toEqual({patch:{uf_origem:"DF",municipio_ibge:"5300108",cidade_origem:"Brasília"}});
  expect(territorialPatch({ufOrigem:"SP",municipioIbge:"5300108"})).toHaveProperty("erro");
  expect(territorialPatch({ufOrigem:"DF",municipioIbge:"9999999"})).toHaveProperty("erro");
  expect(territorialPatch({ufOrigem:"BA",municipioIbge:null})).toEqual({patch:{uf_origem:"BA",municipio_ibge:null,cidade_origem:null}});
  expect(territorialPatch({ufOrigem:null,municipioIbge:null})).toEqual({patch:{uf_origem:null,municipio_ibge:null,cidade_origem:null}});
  expect(territorialPatch({})).toEqual({patch:{}});
 });
});
