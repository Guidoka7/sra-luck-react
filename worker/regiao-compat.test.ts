import {describe,it,expect} from "vitest";
import {colunaRegiaoAusente,semColunaRegiao} from "./regiao-compat";
describe("compatibilidade com schema anterior",()=>{
 it("não mascara falha de permissão ou coluna diferente",()=>{
  expect(colunaRegiaoAusente({code:"42703",message:"column clientes.regiao_origem does not exist"})).toBe(true);
  expect(colunaRegiaoAusente({code:"PGRST204",message:"Could not find the regiao_origem column in schema cache"})).toBe(true);
  expect(colunaRegiaoAusente({code:"42501",message:"permission denied for regiao_origem"})).toBe(false);
  expect(colunaRegiaoAusente({code:"42703",message:"column cpf does not exist"})).toBe(false);
 });
 it("conserva identidade e cidade",()=>expect(semColunaRegiao("id,uf_origem,regiao_origem,cidade_origem")).toBe("id,uf_origem,cidade_origem"));
});
