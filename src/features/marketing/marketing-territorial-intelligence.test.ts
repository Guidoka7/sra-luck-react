import fs from "node:fs";
import path from "node:path";
import { describe,it,expect } from "vitest";
import { rankingTerritorialCities } from "./marketing-territorial-intelligence";
import type { SalesMapPoint } from "./marketing-sales-map-data";

const points:SalesMapPoint[]=[
 {municipioId:"2927408",municipio:"Salvador",uf:"BA",latitude:-12.97,longitude:-38.5,online:2,presencial:1},
 {municipioId:"5300108",municipio:"Brasília",uf:"DF",latitude:-15.79,longitude:-47.93,online:1,presencial:0},
 {municipioId:"3550308",municipio:"São Paulo",uf:"SP",latitude:-23.53,longitude:-46.63,online:0,presencial:0},
];
describe("inteligência territorial com dados autorizados",()=>{
 it("ranking respeita apenas pontos recebidos do endpoint e ordena por volume",()=>{
  expect(rankingTerritorialCities(points,"ambos",null).map(x=>[x.uf,x.contratos]))
   .toEqual([["BA",3],["DF",1]]);
  expect(rankingTerritorialCities(points,"online","BA").map(x=>x.contratos)).toEqual([2]);
  expect(rankingTerritorialCities(points,"presencial","DF")).toEqual([]);
 });
 it("não gera vendas nem cidades ausentes da resposta",()=>{
  expect(rankingTerritorialCities([], "ambos",null)).toEqual([]);
  expect(rankingTerritorialCities(points,"presencial","SP")).toEqual([]);
 });
});

describe("Mapa: opções visíveis de camadas",()=>{
 it("mantém somente Clientes, removendo os botões Contratos, Leads e Investimento",()=>{
  const code=fs.readFileSync(path.join(process.cwd(),"src/features/marketing/MarketingMappingSales.tsx"),"utf8");
  const inicio=code.indexOf('className="mk-ti-layer-switch"');
  const fim=code.indexOf("</div>",inicio);
  const controls=inicio>=0&&fim>inicio?code.slice(inicio,fim):"";
  expect(controls).toContain('key:"clientes",title:"Clientes"');
  expect(controls).not.toMatch(/key:"(?:contratos|leads|investimento)"/);
  expect(code).toContain('layer==="clientes"?"clientes":"contratos"');
 });
});
