import { describe,expect,it } from "vitest";
import { corDoEstado, ESTADO_SEM_MOVIMENTO, mapaCalorPorEstado } from "./marketing-state-heat";
import type { SalesMapPoint } from "./marketing-sales-map-data";
const make=(uf:string,id:string,online:number,presencial:number):SalesMapPoint=>({
 uf,municipioId:id,municipio:"Município de teste",latitude:-15,longitude:-48,online,presencial
});
const sample=[
 make("SP","3550308",10,4),make("SP","3509502",2,4),
 make("MG","3106200",5,1),make("DF","5300108",1,0),
];
describe("Marketing: calor por UF",()=>{
 it("soma cidades de uma UF e recalibra pelo maior estado nacional, não pela cidade",()=>{
  expect(mapaCalorPorEstado(sample,"ambos")).toEqual({
   porUf:{SP:20,MG:6,DF:1},pico:20,estadoPico:"SP",total:27
  });
 });
 it("atualiza a comparação ao alternar modalidade e não confunde o total geral",()=>{
  expect(mapaCalorPorEstado(sample,"online")).toEqual({
   porUf:{SP:12,MG:5,DF:1},pico:12,estadoPico:"SP",total:18
  });
  expect(mapaCalorPorEstado(sample,"presencial")).toEqual({
   porUf:{SP:8,MG:1},pico:8,estadoPico:"SP",total:9
  });
 });
 it("sem dados continua cinza, nunca exibe vermelho artificial",()=>{
  expect(mapaCalorPorEstado([],"ambos")).toEqual({porUf:{},pico:0,estadoPico:null,total:0});
  expect(corDoEstado(0,0)).toBe(ESTADO_SEM_MOVIMENTO);
  expect(corDoEstado(0,25)).toBe(ESTADO_SEM_MOVIMENTO);
  expect(corDoEstado(10,0)).toBe(ESTADO_SEM_MOVIMENTO);
  expect(corDoEstado(NaN,10)).toBe(ESTADO_SEM_MOVIMENTO);
 });
 it("primeiro movimento é pálido; maior estado é vermelho; comparações são estáveis",()=>{
  expect(corDoEstado(1,100)).toMatch(/^#[0-9A-F]{6}$/);
  expect(corDoEstado(1,100)).not.toBe(ESTADO_SEM_MOVIMENTO);
  expect(corDoEstado(100,100)).toBe("#B7252B");
  expect(corDoEstado(25,100)).toBe(corDoEstado(25,100));
  expect(corDoEstado(25,100)).not.toBe(corDoEstado(100,100));
  expect(corDoEstado(300,100)).toBe("#B7252B");
 });
 it("sem variação de resultados ao mudar apenas a UF em foco",()=>{
  const full=mapaCalorPorEstado(sample,"ambos");
  const focusedUf="DF";
  expect(corDoEstado(full.porUf[focusedUf],full.pico)).toBe(corDoEstado(1,20));
 });
});
