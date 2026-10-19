import { describe, expect, it } from "vitest";
import { cpfValido, dataNascimentoValida, getAppAccessRequirements } from "./app-access";

const HOJE = "2026-09-22";

describe("dataNascimentoValida", () => {
  it("aceita datas ISO reais e a própria data de hoje", () => {
    expect(dataNascimentoValida("1990-01-01", HOJE)).toBe(true);
    expect(dataNascimentoValida("2000-02-29", HOJE)).toBe(true);
    expect(dataNascimentoValida(HOJE, HOJE)).toBe(true);
  });

  it("rejeita datas futuras, impossíveis, vazias e formatos diferentes de ISO", () => {
    expect(dataNascimentoValida("2026-09-23", HOJE)).toBe(false);
    expect(dataNascimentoValida("2025-02-30", HOJE)).toBe(false);
    expect(dataNascimentoValida("", HOJE)).toBe(false);
    expect(dataNascimentoValida(null, HOJE)).toBe(false);
    expect(dataNascimentoValida("31/12/1990", HOJE)).toBe(false);
    expect(dataNascimentoValida("abc", HOJE)).toBe(false);
  });
});

describe("requisitos para acesso ao app", () => {
  const cpf = "52998224725";

  it("mantém a validação de CPF e exige nascimento válido + financeiro persistido", () => {
    expect(cpfValido(cpf)).toBe(true);
    const ok = getAppAccessRequirements({ name: "Cliente Teste", cpf, birthDate: "1990-01-01", closingDate: "2026-09-01", installmentCount: 1 }, HOJE);
    expect(ok.canRelease).toBe(true);
    expect(ok.missing).toEqual([]);
  });

  it("marca data futura como requisito ausente e impede a liberação", () => {
    const r = getAppAccessRequirements({ name: "Cliente Teste", cpf, birthDate: "2026-09-23", installmentCount: 1 }, HOJE);
    expect(r.hasBirthDate).toBe(false);
    expect(r.canRelease).toBe(false);
    expect(r.missing).toContain("data_nascimento");
  });
});


describe("fechamento obrigatório para novas liberações",()=>{
 const base={name:"Cliente Teste",cpf:"52998224725",birthDate:"1990-01-01",installmentCount:1};
 it("bloqueia sem fechamento mesmo com financeiro e demais dados completos",()=>{
  const r=getAppAccessRequirements(base,HOJE);expect(r.canRelease).toBe(false);expect(r.missing).toEqual(["data_fechamento"]);
 });
 it("não dispensa fechamento quando o financeiro é opcional",()=>{
  expect(getAppAccessRequirements({...base,installmentCount:0},HOJE,{requireFinancial:false}).canRelease).toBe(false);
 });
 it("rejeita datas impossíveis ou futuras e aceita a data real salva",()=>{
  for(const closingDate of ["2026-02-30","2026-09-23","",null])expect(getAppAccessRequirements({...base,closingDate},HOJE).hasClosingDate).toBe(false);
  expect(getAppAccessRequirements({...base,closingDate:"2026-09-01"},HOJE).canRelease).toBe(true);
 });
});
