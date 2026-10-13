import { describe,expect,it } from "vitest";
import { EMPTY_SALES_MAP,heatIntensity,isSalesMapResponse,resumoMapa,vendasNoCanal,type SalesMapPoint } from "./marketing-sales-map-data";
const city:SalesMapPoint={municipioId:"5300108",municipio:"Brasília",uf:"DF",latitude:-15.79,longitude:-47.88,online:3,presencial:2};
const other:SalesMapPoint={municipioId:"3550308",municipio:"São Paulo",uf:"SP",latitude:-23.55,longitude:-46.63,online:6,presencial:1};
describe("marketing sales map: contract and auditable aggregation",()=>{
 it("empty and disconnected data must not impersonate zero real sales",()=>{expect(isSalesMapResponse(EMPTY_SALES_MAP)).toBe(true);expect(EMPTY_SALES_MAP.semGeolocalizacao).toBeNull();});
 it("rejects fabricated, invalid or private identifiers",()=>{
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,status:"aguardando_integracao",pontos:[city]})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,status:"pronto",pontos:[{...city,latitude:-72}]})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,status:"pronto",pontos:[{...city,online:-1}]})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,status:"pronto",pontos:[{...city,municipioId:"abc"}]})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,status:"pronto",pontos:[city,city]})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,ano:2019})).toBe(false);
   expect(isSalesMapResponse({...EMPTY_SALES_MAP,ano:2026})).toBe(true);
 });
 it("channel filtering counts only selected contract type",()=>{
  expect(vendasNoCanal(city,"online")).toBe(3);expect(vendasNoCanal(city,"presencial")).toBe(2);expect(vendasNoCanal(city,"ambos")).toBe(5);
  expect(resumoMapa([city,other],"ambos")).toEqual({online:9,presencial:3,filtradas:12,cidades:2});
  expect(resumoMapa([city,other],"online","DF")).toEqual({online:3,presencial:2,filtradas:3,cidades:1});
  expect(resumoMapa([city,other],"presencial","SP")).toEqual({online:6,presencial:1,filtradas:1,cidades:1});
 });
 it("zero density never paints synthetic heat",()=>{
   expect(heatIntensity(0,10)).toBe(0);expect(heatIntensity(5,0)).toBe(0);
   expect(heatIntensity(25,100)).toBe(.5);expect(heatIntensity(100,100)).toBe(1);
 });
 it("agregados apenas por UF não são tratados como municípios inventados",()=>{
  const ready={...EMPTY_SALES_MAP,status:"pronto",pontos:[city],semCidadePorUf:[{uf:"SP",online:3,presencial:1}]};
  expect(isSalesMapResponse(ready)).toBe(true);
  expect(isSalesMapResponse({...ready,semCidadePorUf:[{uf:"XY",online:1,presencial:0}]})).toBe(false);
  expect(isSalesMapResponse({...ready,semCidadePorUf:[{uf:"SP",online:1,presencial:0},{uf:"SP",online:1,presencial:0}]})).toBe(false);
  expect(isSalesMapResponse({...ready,semCidadePorUf:[{uf:"SP",online:-1,presencial:0}]})).toBe(false);
  expect(isSalesMapResponse({...ready,status:"aguardando_integracao",pontos:[]})).toBe(false);
 });

});
