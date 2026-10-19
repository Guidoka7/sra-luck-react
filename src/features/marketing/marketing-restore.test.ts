import { describe,it,expect } from "vitest";
import { readFileSync } from "node:fs";
import { adaptarMapaGeograficoReal } from "./marketing-sales-map-data";

const read=(file:string)=>readFileSync(file,"utf8");

describe("regressão: painel Marketing original preservado",()=>{
 it("mantém rota, proteção e navegação do Marketing sem substituir Power BI",()=>{
  const app=read("src/main.tsx"),shell=read("src/components/admin-zip/AdminZipShell.tsx");
  for(const name of ["MarketingExperience","MarketingMappingSales","MarketingPasswordGate"])
   expect(app).toContain(name);
  expect(app).toContain('path === "/admin/marketing"');
  expect(app).toContain('path === "/admin/marketing/mapeamento-vendas"');
  expect(app).toContain('conteudo = <AdminBi />');
  expect(shell).toContain('href: "/admin/marketing"');
  expect(shell).toContain('href: "/admin/power-bi"');
 });
 it("verifica senha no Worker antes de oferecer dados financeiros ou territoriais",()=>{
  const server=read("worker/index.ts");
  const idx=server.indexOf("const blocked = await requireMarketingPassword(request, env)");
  const endpoint=server.indexOf("const marketing = await marketingEcossistemaApi(request, env)");
  expect(idx).toBeGreaterThan(0);
  expect(endpoint).toBeGreaterThan(idx);
  expect(server).toContain('url.pathname === "/api/admin/marketing/anual"');
  expect(server).toContain("marketingPasswordApi(request, env)");
 });
 it("lê apenas base real: clientes registradas e negócios RD vinculados são métricas separadas",()=>{
  const api=read("worker/admin-marketing-ecosystem.ts");
  expect(api).toContain('tipo==="clientes"');
  expect(api).toContain('metrica:"clientes_cadastradas"');
  expect(api).toContain('metrica:"clientes_com_negocio_ganho_rd_vinculado"');
  expect(api).toContain('carregarClientesComVendaGanha(db,ano,mes)');
 });
});
describe("adaptador de mapa: sem inventar cidades ou coordenadas",()=>{
 it("não inventa municípios quando o banco retorna mapa vazio",()=>{
  const result=adaptarMapaGeograficoReal({
   ano:2026,status:"sem_vinculo_rd_cliente",pontos:[],
   cobertura:{vendasGanhasVinculadas:0,clientesDistintas:0,semLocalizacao:0},
  },2026);
  expect(result).toMatchObject({status:"aguardando_integracao",pontos:[],semGeolocalizacao:0});
 });
 it("valida códigos IBGE oficiais antes de localizar cidade",()=>{
  const result=adaptarMapaGeograficoReal({
   ano:2026,status:"parcial",
   pontos:[{uf:"DF",cidade:"Brasília",municipioIbge:"5300108",clientes:2,online:1,presencial:1,semModalidade:0}],
   cobertura:{semLocalizacao:0},
  },2026);
  expect(result?.pontos).toHaveLength(1);
  expect(result?.pontos[0]).toMatchObject({municipioId:"5300108",online:1,presencial:1,uf:"DF"});
 });
 it("cidade ou IBGE incompatíveis nunca recebem coordenadas supostas",()=>{
  const result=adaptarMapaGeograficoReal({
   ano:2026,status:"parcial",
   pontos:[{uf:"DF",cidade:"Goiânia",municipioIbge:"5300108",clientes:1,online:1,presencial:0,semModalidade:0}],
   cobertura:{semLocalizacao:0},
  },2026);
  expect(result?.pontos).toHaveLength(0);
  expect(result?.semCidadePorUf).toEqual([{uf:"DF",online:1,presencial:0}]);
 });
});
