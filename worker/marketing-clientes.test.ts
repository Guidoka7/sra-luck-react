import { describe,expect,it } from "vitest";
import { montarTerritorioClientes } from "./marketing-clientes";
import { montarTerritorioVendas } from "./marketing-territorio";
const client={id:"cliente-1",nome_completo:"Exemplo",created_at:"2026-10-12T19:00:00Z",uf_origem:"DF",municipio_ibge:"5300108",modalidade_venda:"online",ativo:true};
describe("geolocalização de clientes cadastradas sem atribuir vendas fictícias",()=>{
 it("mostra cliente manual no ano de cadastro e em município IBGE real",()=>{
  const {mapa,relatorio}=montarTerritorioClientes(2026,[client]);
  expect(mapa.tipoRegistro).toBe("clientes");
  expect(mapa.status).toBe("pronto");
  expect(mapa.pontos).toMatchObject([{municipioId:"5300108",uf:"DF",online:1,presencial:0}]);
  expect(relatorio.registros).toHaveLength(1);
  expect(relatorio.registros[0].fechadoEm).toBe("2026-10-12");
  expect(relatorio.tipoRegistro).toBe("clientes");
 });
 it("não acrescenta a cliente manual à camada de contratos CRM nem duplica clientes",()=>{
  expect(montarTerritorioVendas(2026,[],[]).mapa.pontos).toHaveLength(0);
  const response=montarTerritorioClientes(2026,[client]);
  expect(response.mapa.pontos[0].online+response.mapa.pontos[0].presencial).toBe(1);
 });
 it("exclui cadastros arquivados e não inventa cidades ou modalidades",()=>{
  const data=montarTerritorioClientes(2026,[{...client,id:"arquivado",ativo:false},
   {...client,id:"sem-cidade",municipio_ibge:null},
   {...client,id:"sem-canal",modalidade_venda:null}]);
  expect(data.mapa.pontos).toHaveLength(0);
  expect(data.mapa.semCidadePorUf).toEqual([{uf:"DF",online:1,presencial:0}]);
  expect(data.mapa.semCanal).toBe(1);
 });
 it("filtra cadastro pelo ano de registro, sem usar data de fechamento inexistente",()=>{
  expect(montarTerritorioClientes(2025,[client]).mapa.pontos).toHaveLength(0);
 });
});
