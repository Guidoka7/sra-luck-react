import { describe, it, expect } from "vitest";
import { demoMonthlyContracts, demoOrigins, demoTerritorialSelection, rankingTerritorialCities } from "./marketing-territorial-intelligence";
import { resumoMapa } from "./marketing-sales-map-data";
import type { DemoClient } from "./marketing-demo-data";
const clients:DemoClient[]=[
 {id:"1",nome:"Teste 1",municipioId:"2927408",municipio:"Salvador",uf:"BA",latitude:-12.9,longitude:-38.5,fechadoEm:"2026-01-07",modalidade:"online",situacao:"ativo",valorContrato:12500,parcelasTotal:12,parcelasPagas:2,origem:"Instagram"},
 {id:"2",nome:"Teste 2",municipioId:"2927408",municipio:"Salvador",uf:"BA",latitude:-12.9,longitude:-38.5,fechadoEm:"2026-02-17",modalidade:"presencial",situacao:"ativo",valorContrato:12500,parcelasTotal:12,parcelasPagas:2,origem:"Indicação"},
 {id:"3",nome:"Teste 3",municipioId:"5300108",municipio:"Brasília",uf:"DF",latitude:-15.7,longitude:-47.8,fechadoEm:"2026-02-17",modalidade:"online",situacao:"ativo",valorContrato:12500,parcelasTotal:12,parcelasPagas:2,origem:"Instagram"},
 {id:"4",nome:"Teste 4",municipioId:"2927408",municipio:"Salvador",uf:"BA",latitude:-12.9,longitude:-38.5,fechadoEm:"2025-02-17",modalidade:"online",situacao:"ativo",valorContrato:12500,parcelasTotal:12,parcelasPagas:2,origem:"Instagram"},
];
describe("inteligência territorial compacta (fonte isolada de demonstração)",()=>{
 it("filtros de origem e modalidade afetam apenas contratos verdadeiramente pertencentes ao recorte",()=>{
  const instagram=demoTerritorialSelection(clients,2026,"ambos","Instagram");
  expect(instagram.map(x=>x.municipio).sort()).toEqual(["Brasília","Salvador"]);
  expect(resumoMapa(instagram,"ambos").filtradas).toBe(2);
  expect(resumoMapa(instagram,"ambos","BA").filtradas).toBe(1);
  expect(instagram.every(x=>x.presencial===0)).toBe(true);
  expect(demoTerritorialSelection(clients,2026,"presencial","Instagram")).toHaveLength(0);
 });
 it("ranking exclui zero vendas e respeita ano, UF e modalidade sem atribuição por localização presumida",()=>{
  const points=demoTerritorialSelection(clients,2026,"ambos","");
  expect(rankingTerritorialCities(points,"ambos",null).map(x=>[x.municipio,x.contratos])).toEqual([["Salvador",2],["Brasília",1]]);
  expect(rankingTerritorialCities(points,"online","BA").map(x=>[x.municipio,x.contratos])).toEqual([["Salvador",1]]);
  expect(rankingTerritorialCities(points,"presencial","DF")).toEqual([]);
 });
 it("as origens e a série mensal têm exatamente a mesma coorte do mapa",()=>{
  expect(demoOrigins(clients,2026,"ambos",null)).toEqual([{name:"Instagram",count:2},{name:"Indicação",count:1}]);
  expect(demoOrigins(clients,2026,"presencial","BA")).toEqual([{name:"Indicação",count:1}]);
  const series=demoMonthlyContracts(clients,2026,"ambos","BA","");
  expect(series.slice(0,3)).toEqual([1,1,0]);
  expect(series.reduce((a,b)=>a+b,0)).toBe(2);
  expect(demoMonthlyContracts(clients,2026,"ambos","BA","Instagram").reduce((a,b)=>a+b,0)).toBe(1);
 });
});
