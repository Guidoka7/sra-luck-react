import {describe,it,expect} from "vitest";
import {montarTerritorioVendas} from "./marketing-territorio";
const base={nome_completo:"Cliente Teste",data_venda:"2026-09-14",tipo_agendamento_crm:"online",tipo_venda:"boleto",modalidade_venda_manual:null,uf_origem:"DF",municipio_ibge:"5300108"};
describe("mapa de vendas: somente informação confirmada no CRM/cadastro",()=>{
 it("agrega por cidade IBGE e separa online e presencial",()=>{
  const data=montarTerritorioVendas(2026,[{...base,id:"a",cliente_id:null},{...base,id:"b",cliente_id:null,modalidade_venda_manual:"presencial"}],[]);
  expect(data.mapa.status).toBe("pronto");
  expect(data.mapa.pontos).toHaveLength(1);
  expect(data.mapa.pontos[0]).toMatchObject({municipioId:"5300108",uf:"DF",online:1,presencial:1});
  expect(data.relatorio.registros).toHaveLength(2);
 });
 it("prioriza correção manual na cliente vinculada sem alterar CRM",()=>{
  const data=montarTerritorioVendas(2026,[{...base,id:"c",cliente_id:"client-1"}],
   [{id:"client-1",uf_origem:"SP",municipio_ibge:"3550308",modalidade_venda:"presencial"}]);
  expect(data.mapa.pontos[0]).toMatchObject({uf:"SP",municipioId:"3550308",presencial:1});
 });
 it("UF sem município não vira onda fictícia e data de cadastro não substitui fechamento",()=>{
  const data=montarTerritorioVendas(2026,[{...base,id:"d",cliente_id:null,municipio_ibge:null}],[]);
  expect(data.mapa.pontos).toHaveLength(0);
  expect(data.mapa.semCidadePorUf).toEqual([{uf:"DF",online:1,presencial:0}]);
  expect(montarTerritorioVendas(2025,[{...base,id:"d",cliente_id:null}],[]).relatorio.registros).toHaveLength(0);
 });
 it("se não há modalidade explícita, não conta como venda online ou presencial",()=>{
  const data=montarTerritorioVendas(2026,[{...base,id:"e",cliente_id:null,tipo_agendamento_crm:null,tipo_venda:"online"}],[]);
  expect(data.mapa.pontos).toHaveLength(0);
  expect(data.mapa.semCanal).toBe(1);
 });
});
