import { describe,expect,it } from "vitest";
import fs from "node:fs";
const map=fs.readFileSync("src/features/marketing/MarketingMappingSales.tsx","utf8");
describe("navegação territorial sem ondas",()=>{
 it("não renderiza ondas e oferece acesso direto às localidades dos estados",()=>{
  expect(map).not.toContain('className="mk-geo-city-wave"');
  expect(map).not.toContain('className="mk-geo-uf-only-wave"');
  expect(map).toContain('aria-label="Explorar cidades e regiões por estado"');
 });
 it("mantém as camadas não integradas indisponíveis e as contagens de UF reais",()=>{
  expect(map).toContain('const geographicLayer=clientesLayer||layer==="contratos"');
  expect(map).toContain('Object.entries(intensidade.porUf)');
  expect(map).toContain('geographicLayer&&modalUf&&<MarketingStateModal');
 });
});
