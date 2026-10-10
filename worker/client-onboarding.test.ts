import { describe, it, expect } from "vitest";
import { pinValido, hashPin, verifyPin } from "./client-onboarding";
import { deLinha, validarAlteracaoRegras } from "./regras-operacionais";

describe("Cadastro inicial protegido",()=>{
 it("não aceita PIN curto, não numérico nem vazio",()=>{
  expect(pinValido("123456")).toBe(true);
  expect(["12345","1234567","12a456","",null].every(x=>!pinValido(x))).toBe(true);
 });
 it("armazena somente hash com salt e compara sem expor PIN",async()=>{
  const secret="secret".repeat(12);
  const one=await hashPin("123456",secret);
  const two=await hashPin("123456",secret);
  expect(one.hash).not.toBe(two.hash);
  expect(one.hash).not.toContain("123456");
  expect(await verifyPin("123456",secret,one)).toBe(true);
  expect(await verifyPin("999999",secret,one)).toBe(false);
 });
 it("flags iniciam desligadas e rejeitam localização obrigatória sem coleta",()=>{
  expect(deLinha({}).appPinHabilitado).toBe(false);
  expect(deLinha({}).appLocalizacaoHabilitada).toBe(false);
  expect(deLinha({}).appLocalizacaoObrigatoria).toBe(false);
  expect(validarAlteracaoRegras({appLocalizacaoObrigatoria:true}).ok).toBe(false);
  expect(validarAlteracaoRegras({appLocalizacaoHabilitada:true,appLocalizacaoObrigatoria:true}).ok).toBe(true);
 });
});