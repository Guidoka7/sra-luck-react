import { describe,it,expect } from "vitest";
import { adaptarMapaGeograficoReal, resumoMapa } from "./marketing-sales-map-data";
import { cidadesOrdenadas } from "./marketing-state-city-data";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import boundaries from "./df-regioes-limites.json";
import { MarketingLocalityMap, localityLabels } from "./MarketingLocalityMap";
const point=(uf:string,cidade:string,online:number,municipioIbge="")=>({uf,cidade,online,presencial:1,clientes:online+1,semModalidade:0,municipioIbge});
const adapt=(pontos:ReturnType<typeof point>[])=>adaptarMapaGeograficoReal({ano:2026,pontos,cobertura:{semLocalizacao:0}},2026)!;
describe("localidades verificadas e contagens reconciliadas",()=>{
 it("separa Ceilândia, Planaltina DF e Planaltina GO e mantém Brasília sem região",()=>{
  const result=adapt([point("DF","Ceilândia",8,"5300108"),point("DF","Planaltina",3),point("GO","Planaltina",2),point("DF","Brasília",4,"5300108")]);
  expect(result.pontos).toHaveLength(4);
  expect(new Set(result.pontos.map(p=>p.municipioId)).size).toBe(4);
  expect(result.semGeolocalizacao).toBe(0);
  const df=cidadesOrdenadas("DF",result.pontos,"ambos").comVendas;
  expect(df.map(p=>[p.nome,p.volume])).toEqual([["Ceilândia",9],["Brasília",5],["Planaltina",4]]);
  expect(cidadesOrdenadas("DF",result.pontos,"presencial").comVendas.every(p=>p.volume===1)).toBe(true);
  expect(result.pontos.find(p=>p.municipio==="Ceilândia")?.longitude).not.toBe(result.pontos.find(p=>p.municipio==="Planaltina")?.longitude);
 });
 it("soma grafias com e sem acento sem duplicar localidade e resolve cidade sem IBGE",()=>{
  const result=adapt([point("DF","Ceilândia",2),point("DF","CEILANDIA",3),point("GO","Goiânia",5)]);
  expect(result.pontos).toHaveLength(2);
  expect(result.pontos.find(p=>p.uf==="DF")).toMatchObject({online:5,presencial:2});
  expect(result.pontos.find(p=>p.uf==="GO")?.municipioId).toBe("5208707");
 });
 it("não adivinha região ou ignora código contraditório",()=>{
  const result=adapt([point("DF","Região desconhecida",2),point("DF","Ceilândia",3,"5208707")]);
  expect(result.pontos).toEqual([]);
  expect(result.semCidadePorUf).toEqual([{uf:"DF",online:5,presencial:2}]);
  expect(result.semGeolocalizacao).toBe(7);
 });
 it("inclui UF sem localidade no total sem criar uma cidade no ranking",()=>{
  const result=adapt([point("DF","Ceilândia",2),point("DF","Região desconhecida",4)]);
  expect(resumoMapa(result.pontos,"ambos","DF",result.semCidadePorUf)).toMatchObject({filtradas:8,online:6,presencial:2,cidades:1});
  expect(cidadesOrdenadas("DF",result.pontos,"ambos").comVendas).toHaveLength(1);
 });
 it("afasta os rótulos sobrepostos preservando as posições geográficas",()=>{
  const input=[{x:250,y:150},{x:250,y:150},{x:253,y:151}];
  const result=localityLabels(input);
  expect(result.map(({x,y})=>({x,y}))).toEqual(input);
  for(let i=0;i<result.length;i++)for(let j=0;j<i;j++)expect(Math.hypot(result[i].labelX-result[j].labelX,result[i].labelY-result[j].labelY)).toBeGreaterThanOrEqual(28);
 });
});

describe("mapa do DF sem atribuição artificial",()=>{
 const render=(pontos:ReturnType<typeof point>[])=>{
  const data=adapt(pontos);
  return renderToStaticMarkup(createElement(MarketingLocalityMap,{uf:"DF",rows:cidadesOrdenadas("DF",data.pontos,"ambos").comVendas,points:data.pontos,selectedId:null,onSelect:()=>{}}));
 };
 it("substitui a silhueta vazia por orientação quando só existe Brasília genérica",()=>{
  const html=render([point("DF","Brasília",1)]);
  expect(html).toContain("Região da cliente ainda não informada");
  expect(html).toContain("perfil da cliente");
  expect(html).not.toContain("<svg");
 });
 it("exibe os 35 limites oficiais e destaca apenas as regiões com registros",()=>{
  const html=render([point("DF","Ceilândia",3),point("DF","Planaltina",2),point("DF","Brasília",1)]);
  expect(boundaries.regioes).toHaveLength(35);
  expect((html.match(/class="mk-locality-region /g)||[])).toHaveLength(35);
  expect((html.match(/has-movement/g)||[])).toHaveLength(2);
  expect(html).toContain("cadastros sem região");
  expect(html).not.toContain("NaN");
  expect(html).not.toContain("Infinity");
  const parkWay=boundaries.regioes.find(r=>r.nome==="PARK WAY")!;
  expect(parkWay.geometry.type).toBe("MultiPolygon");
  expect(parkWay.geometry.coordinates.length).toBeGreaterThan(1);
 });
});
