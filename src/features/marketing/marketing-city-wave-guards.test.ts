import { describe,expect,it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read=(file:string)=>fs.readFileSync(path.join(process.cwd(),file),"utf8");
describe("Mapa territorial: ondas somente em localidades verificadas",()=>{
 const map=read("src/features/marketing/MarketingMappingSales.tsx");
 const css=read("src/features/marketing/marketing-mapping-sales.css");
 it("renderiza as ondas por município e seleciona cidade sem tocar na malha estadual",()=>{
  expect(map).toContain("cidadesComMovimento(filteredPoints,channel)");
  expect(map).toContain("cidadesVisiveis.map((p,i)=>");
  expect(map).toContain("project(p.longitude,p.latitude)");
  expect(map).toContain('className="mk-geo-city-wave"');
  expect(map).toContain("selectCity(p);");
  expect(map).toContain("i<36");
 });
 it("não atribui cidades inventadas a registros que contêm apenas a UF",()=>{
  expect(map).toContain("movimentoSemCidade(semCidade,channel)");
  expect(map).toContain("Object.entries(movimentoUfSemCidade)");
  expect(map).toContain("UF_CENTER[code]");
  expect(map).toContain('className="mk-geo-uf-only-ring"');
 });
 it("isola clientes e contratos de leads não integrados",()=>{
  expect(map).toContain('const geographicLayer=clientesLayer||layer==="contratos"');
  expect(map).toContain('layer==="clientes"?"clientes":"contratos"');
  expect(map).toContain('geographicLayer&&ready&&<g className="mk-geo-city-signals">');
  expect(map).toContain('geographicLayer&&ready&&<g className="mk-geo-uf-only-signals">');
  expect(map).toContain('geographicLayer&&ready?cidadesComMovimento(filteredPoints,channel):[]');
 });
 it("mantém acessibilidade, desempenho e movimento reduzido",()=>{
  expect(map).toContain(".slice(0,240)");
  expect(map).toContain('role="button" tabIndex={0}');
  expect(css).toContain("@media(prefers-reduced-motion:reduce)");
  expect(css).toContain(".mk-geo-city-wave,.mk-geo-uf-only-wave{animation:none!important");
 });
});
