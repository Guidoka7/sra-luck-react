import { describe, expect, it } from "vitest";
import { cidadesOrdenadas, municipioPorCodigo, municipiosDoEstado } from "./marketing-state-city-data";
import type { SalesMapPoint } from "./marketing-sales-map-data";
const sample: SalesMapPoint[]=[
 {municipioId:"3550308",municipio:"São Paulo",uf:"SP",latitude:-23.55,longitude:-46.63,online:1,presencial:3},
 {municipioId:"3509502",municipio:"Campinas",uf:"SP",latitude:-22.9,longitude:-47.06,online:8,presencial:0},
 {municipioId:"5300108",municipio:"Brasília",uf:"DF",latitude:-15.79,longitude:-47.88,online:5,presencial:1},
];
describe("Brazilian municipality registry and state ranking",()=>{
 it("covers the 5571 IBGE localities, all 27 federative units and the 2025 new MT municipality",()=>{
  const codes=["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];
  expect(codes.reduce((n,uf)=>n+municipiosDoEstado(uf).length,0)).toBe(5571);
  expect(municipiosDoEstado("DF").map(x=>x.nome)).toEqual(["Brasília"]);
  expect(municipioPorCodigo("5101837")?.nome).toBe("Boa Esperança do Norte");
  expect(municipiosDoEstado("SP").length).toBeGreaterThan(600);
 });
 it("prioritizes cities with sales in the selected channel without hiding remaining towns",()=>{
  const online=cidadesOrdenadas("SP",sample,"online");
  expect(online.comVendas.map(x=>x.nome)).toEqual(["Campinas","São Paulo"]);
  expect(online.comVendas.map(x=>x.volume)).toEqual([8,1]);
  expect(online.total).toBe(municipiosDoEstado("SP").length);
  expect(online.semVendas.length).toBe(online.total-2);
  const pres=cidadesOrdenadas("SP",sample,"presencial");
  expect(pres.comVendas.map(x=>x.nome)).toEqual(["São Paulo"]);
  expect(pres.semVendas.some(x=>x.nome==="Campinas")).toBe(true);
 });
 it("keeps cities clickable as zero-volume entries when no sale has been integrated",()=>{
  const df=cidadesOrdenadas("DF",[],"ambos");
  expect(df.total).toBe(1);
  expect(df.comVendas).toHaveLength(0);
  expect(df.semVendas[0].municipioId).toBe("5300108");
 });
});
