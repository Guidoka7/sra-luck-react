import { describe,expect,it } from "vitest";
import { DEMO_CLIENTS, demoClientsForYear, demoFilteredClients, demoReport, demoSalesMap } from "./marketing-demo-data";
import { isSalesMapResponse, resumoMapa } from "./marketing-sales-map-data";
describe("isolated general fictional customers dataset",()=>{
 it("uses 162 clearly fictitious clients and all 27 units",()=>{
   expect(DEMO_CLIENTS).toHaveLength(162);
   expect(new Set(DEMO_CLIENTS.map(c=>c.uf)).size).toBe(27);
   expect(new Set(DEMO_CLIENTS.map(c=>c.id)).size).toBe(DEMO_CLIENTS.length);
   expect(DEMO_CLIENTS.every(c=>c.id.startsWith("DEMO-") && c.nome.startsWith("Cliente Fictícia "))).toBe(true);
   expect(DEMO_CLIENTS.every(c=>/^\d{7}$/.test(c.municipioId))).toBe(true);
 });
 it("covers mixed situations, channels, closing years and parcels",()=>{
   expect(new Set(DEMO_CLIENTS.map(c=>c.modalidade))).toEqual(new Set(["online","presencial"]));
   expect(new Set(DEMO_CLIENTS.map(c=>c.situacao))).toEqual(new Set(["ativo","cancelado","suspenso","negativado","aguardando_financeiro"]));
   expect(new Set(DEMO_CLIENTS.map(c=>c.fechadoEm.slice(0,4)))).toEqual(new Set(["2022","2023","2024","2025","2026"]));
   expect(DEMO_CLIENTS.every(c=>c.parcelasPagas<=c.parcelasTotal&&c.parcelasPagas>=0)).toBe(true);
 });
 it("reuses the same contracts in the annual map, client list and CSV report",()=>{
  for(const year of [2022,2023,2024,2025,2026]){
   const records=demoClientsForYear(year),map=demoSalesMap(year),report=demoReport(year);
   expect(isSalesMapResponse(map)).toBe(true);
   expect(map.source).toBe("demonstracao_sintetica");
   expect(report.source).toBe("demonstracao_sintetica");
   expect(report.registros.length).toBe(records.length);
   expect(demoFilteredClients({ano:year}).length).toBe(records.length);
   expect(resumoMapa(map.pontos,"ambos").filtradas).toBe(records.length);
   for(const channel of ["online","presencial"] as const)
     expect(resumoMapa(map.pontos,channel).filtradas).toBe(report.registros.filter(x=>x.modalidade===channel).length);
  }
 });
 it("for 2026 each unit is represented and geolocated municipality centres, not home addresses",()=>{
  const v=demoClientsForYear(2026);
  expect(new Set(v.map(c=>c.uf)).size).toBe(27);
  expect(v.every(c=>c.latitude>=-34&&c.latitude<=6&&c.longitude>=-74.5&&c.longitude<=-34)).toBe(true);
 });
 it("does not include genuine personal identifiers",()=>{
  for(const c of DEMO_CLIENTS){expect(Object.keys(c)).not.toContain("cpf");expect(Object.keys(c)).not.toContain("email");expect(Object.keys(c)).not.toContain("telefone");}
 });
});
