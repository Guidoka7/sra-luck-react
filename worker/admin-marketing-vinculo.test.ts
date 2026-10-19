import { describe,expect,it } from "vitest";
import { carregarClientesComVendaGanha,agruparLocalizacao } from "./admin-marketing-ecosystem";

type Row={id:string;cliente_id?:string|null;rd_station_id?:string|null;rd_status?:string;[key:string]:unknown};
function dbFixture(vendas:Row[],clientes:Row[]){
 let consultasClientes=0;
 const db={
  from:(table:string)=>{
   const params:{eq?:[string,string];not:string[];ids:string[]|null}={not:[],ids:null};
   const query={
    select:(_fields:string)=>query,
    gte:(_k:string,_v:string)=>query,lt:(_k:string,_v:string)=>query,
    eq:(k:string,v:string)=>{params.eq=[k,v];return query;},
    not:(k:string,_op:string,_v:null)=>{params.not.push(k);return query;},
    order:(_k:string,_opts:unknown)=>query,
    range:async (_a:number,_b:number)=>{
     const data=vendas.filter(v=>(!params.eq||v[params.eq[0]]===params.eq[1])&&
      params.not.every(k=>v[k]!==null&&v[k]!==undefined));
     return{data,error:null};
    },
    in:async (_k:string,ids:string[])=>{
     consultasClientes++;
     return{data:clientes.filter(x=>ids.includes(x.id)),error:null};
    },
   };
   if(table==="clientes"&&clientes.some(x=>x.id==="__must_not_query__"))
    throw new Error("Consulta indevida a clientes sem venda vinculada");
   return query;
  }
 };
 return {db:db as unknown as Parameters<typeof carregarClientesComVendaGanha>[0],contagem:()=>consultasClientes};
}
describe("Contrato de vendas por cidade",()=>{
 it("não cria pontos de calor com clientes que só possuem carta cadastrada",async()=>{
  const f=dbFixture([{id:"deal",rd_status:"won",rd_station_id:"rd",cliente_id:null}],
   [{id:"cliente",data_fechamento_contrato:"2026-09-01",uf_origem:"DF",cidade_origem:"Brasília",valor_contrato:18000}]);
  const r=await carregarClientesComVendaGanha(f.db,2026);
  expect(r.clientes).toEqual([]);
  expect(r.vendasVinculadas).toBe(0);
  expect(f.contagem()).toBe(0);
  expect(agruparLocalizacao(r.clientes).pontos).toEqual([]);
 });
 it("associa somente clientes vinculadas a negócio ganho, uma vez por cliente",async()=>{
  const f=dbFixture([
   {id:"a",rd_status:"won",rd_station_id:"rd-a",cliente_id:"cli"},
   {id:"b",rd_status:"won",rd_station_id:"rd-b",cliente_id:"cli"},
   {id:"c",rd_status:"ongoing",rd_station_id:"rd-c",cliente_id:"outra"}],
   [{id:"cli",data_fechamento_contrato:"2026-09-01",uf_origem:"DF",cidade_origem:"Brasília",municipio_ibge:"5300108",valor_contrato:18000,modalidade_venda:"online",ativo:true},
    {id:"outra",uf_origem:"GO",cidade_origem:"Goiânia",valor_contrato:18000}]);
  const r=await carregarClientesComVendaGanha(f.db,2026);
  expect(r.vendasVinculadas).toBe(2);
  expect(r.clientesDistintas).toBe(1);
  expect(r.clientes).toHaveLength(1);
  expect(agruparLocalizacao(r.clientes).pontos).toMatchObject([{clientes:1,online:1}]);
 });
 it("falha explicitamente se venda ganha aponta para cliente ausente",async()=>{
  const f=dbFixture([{id:"a",rd_status:"won",rd_station_id:"rd-a",cliente_id:"cliente-inexistente"}],[]);
  await expect(carregarClientesComVendaGanha(f.db,2026)).rejects.toThrow("CLIENTE_VINCULADA_INCONSISTENTE");
 });
});


describe("período usa fechamento real, sem data de importação",()=>{
 it("não conta no ano de criação da venda quando o contrato fechou em outro ano",async()=>{
  const f=dbFixture([{id:"d",rd_status:"won",rd_station_id:"rd-d",cliente_id:"c",data_venda:"2026-10-01"}],
    [{id:"c",data_fechamento_contrato:"2025-02-10",uf_origem:"DF",cidade_origem:"Brasília",valor_contrato:1000}]);
  expect((await carregarClientesComVendaGanha(f.db,2026,10)).clientes).toHaveLength(0);
  expect((await carregarClientesComVendaGanha(f.db,2025,2)).clientes).toHaveLength(1);
 });
 it("exclui cliente sem fechamento real mesmo com data_venda preenchida",async()=>{
  const f=dbFixture([{id:"d",rd_status:"won",rd_station_id:"rd-d",cliente_id:"c",data_venda:"2026-10-01"}],
    [{id:"c",uf_origem:"DF",cidade_origem:"Brasília",valor_contrato:1000}]);
  expect((await carregarClientesComVendaGanha(f.db,2026)).vendasVinculadas).toBe(0);
 });
});
