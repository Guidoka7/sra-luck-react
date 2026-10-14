import { describe, expect, it } from "vitest";
import { modalidadeComprovada, validarGeografiaDoPerfil } from "./cliente-geografia";
import { agruparLocalizacao, agruparNegociosRd } from "./admin-marketing-ecosystem";

describe("Perfil — origem territorial e modalidade explícitas", () => {
 it.each([["Online","online"],["PRESENCIAL","presencial"],["On-line","online"],["Agendamento Presencial",null],["online ou presencial",null],["",null]])("%s normaliza apenas modalidade inequívoca", (valor,esperado)=>{
  expect(modalidadeComprovada(valor)).toBe(esperado);
 });
 it("aceita UF/cidade/IBGE verificáveis e não escreve outros campos",()=>{
  expect(validarGeografiaDoPerfil({ufOrigem:"df",cidadeOrigem:"Brasília",municipioIbge:"5300108",modalidadeVenda:"Online"}))
   .toEqual({ok:true,patch:{uf_origem:"DF",cidade_origem:"Brasília",municipio_ibge:"5300108",modalidade_venda:"online"}});
 });
 it("não deixa estado, código IBGE ou modalidade inválida entrarem no banco",()=>{
  expect(validarGeografiaDoPerfil({ufOrigem:"XX"}).ok).toBe(false);
  expect(validarGeografiaDoPerfil({municipioIbge:"123456"}).ok).toBe(false);
  expect(validarGeografiaDoPerfil({modalidadeVenda:"presencial ou online"}).ok).toBe(false);
 });
 it("permite edição parcial sem tocar campos não alterados",()=>{
  expect(validarGeografiaDoPerfil({cidadeOrigem:"Taguatinga"})).toEqual({ok:true,patch:{cidade_origem:"Taguatinga"}});
  expect(validarGeografiaDoPerfil({})).toEqual({ok:true,patch:{}});
 });
 it("apagar cidade remove IBGE anterior sem inferir novo município",()=>{
  expect(validarGeografiaDoPerfil({cidadeOrigem:""})).toEqual({ok:true,patch:{cidade_origem:null,municipio_ibge:null,regiao_origem:null}});
 });
});

describe("Marketing — contratos agregados sem PII e sem localização presumida",()=>{
 it("só agrega clientes com carta, não canceladas e com UF/cidade declaradas",()=>{
  const r=agruparLocalizacao([
   {uf_origem:"DF",cidade_origem:"Brasília",municipio_ibge:"5300108",modalidade_venda:"online",valor_contrato:18000,ativo:true},
   {uf_origem:"DF",cidade_origem:"Brasília",municipio_ibge:"5300108",modalidade_venda:"presencial",valor_contrato:9000,ativo:true},
   {uf_origem:"GO",cidade_origem:null,valor_contrato:19000,ativo:true},
   {uf_origem:"DF",cidade_origem:"Brasília",valor_contrato:10000,ativo:false},
   {uf_origem:"DF",cidade_origem:"Brasília",valor_contrato:0,ativo:true},
  ]);
  expect(r.pontos).toEqual([{uf:"DF",cidade:"Brasília",municipioIbge:"5300108",clientes:2,online:1,presencial:1,semModalidade:0}]);
  expect(r.cobertura).toEqual({comLocalizacao:2,semLocalizacao:1,semCarta:1,semContrato:1});
  expect(JSON.stringify(r)).not.toMatch(/cpf|telefone|email|nome_completo/i);
 });
 it("agrega regiões da cidade e deduplica clientes por id sem criar novo município",()=>{
  const r=agruparLocalizacao([
   {id:"a",uf_origem:"DF",cidade_origem:"Brasília",regiao_origem:"Ceilândia",modalidade_venda:"online",valor_contrato:12000,ativo:true},
   {id:"a",uf_origem:"DF",cidade_origem:"Brasília",regiao_origem:"Ceilândia",modalidade_venda:"online",valor_contrato:12000,ativo:true},
   {id:"b",uf_origem:"DF",cidade_origem:"Brasília",regiao_origem:"Águas Claras",modalidade_venda:"presencial",valor_contrato:12000,ativo:true},
  ]);
  expect(r.pontos).toHaveLength(1);
  expect(r.pontos[0]).toMatchObject({uf:"DF",cidade:"Brasília",clientes:2,online:1,presencial:1,regioes:{"Ceilândia":1,"Águas Claras":1}});
 });
 it("só contabiliza negócios ganhos RD distintos, sem confundir com recebimento",()=>{
  const r=agruparNegociosRd([
   {rd_station_id:"a",rd_status:"won",origem_venda:"Instagram",campanha_local:"Campanha X",tipo_venda:"Presencial",valor_contrato:18000},
   {rd_station_id:"a",rd_status:"won",origem_venda:"Instagram",campanha_local:"Campanha X",tipo_venda:"Presencial",valor_contrato:18000},
   {rd_station_id:"b",rd_status:"lost",origem_venda:"Instagram",valor_contrato:30000},
   {rd_station_id:"c",rd_status:"won",origem_venda:"Instagram",campanha_local:"Campanha X",tipo_venda:"Online",valor_contrato:22000},
  ]);
  expect(r.cobertura.negociosGanhos).toBe(2);
  expect(r.registros).toHaveLength(2);
  expect(r.registros.reduce((sum,x)=>sum+x.valorDeclarado,0)).toBe(40000);
  expect(JSON.stringify(r)).not.toMatch(/rd_station_id|cpf|contato/i);
 });
});
