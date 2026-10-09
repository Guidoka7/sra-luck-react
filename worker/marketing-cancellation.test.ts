import { describe,it,expect } from "vitest";
import { cancellationSummary } from "./marketing-cancellation";
describe("Indicadores de cancelamentos do Marketing",()=>{
 it("calcula proporção de cancelados entre clientes CADASTRADOS no mês/ano pelo status atual, não confunde evento",()=>{
  const clients=[
   {id:"a",nome_completo:"Ana",created_at:"2026-09-25T10:00:00Z",status_contrato:"cancelado"},
   {id:"b",nome_completo:"Bia",created_at:"2026-09-27T10:00:00Z",status_contrato:"ativo"},
   {id:"c",nome_completo:"Cris",created_at:"2026-10-01T10:00:00Z",status_contrato:"ativo"},
   {id:"d",nome_completo:"Dea",created_at:"2026-10-02T10:00:00Z",status_contrato:"suspenso"}
  ];
  const result=cancellationSummary(clients,[],2026);
  expect(result.ano).toMatchObject({ativos:2,cancelados:1,total:3});
  expect(result.ano.taxa).toBeCloseTo(33.33,2);
  expect(result.meses[8]).toMatchObject({ativos:1,cancelados:1,total:2,taxa:50,canceladosSemData:1,cancelamentosComData:[]});
  expect(result.meses[9]).toMatchObject({ativos:1,cancelados:0,total:1,taxa:0});
  expect(result.meses[10]).toMatchObject({ativos:0,cancelados:0,total:0,taxa:null});
 });
 it("considera somente transição explícita para cancelado e usa data do evento em vez de created/updated_at",()=>{
  const clients=[
   {id:"a",nome_completo:"Ana",created_at:"2026-09-25",updated_at:"2026-10-19",status_contrato:"cancelado"},
   {id:"b",nome_completo:"Bia",created_at:"2026-09-26",status_contrato:"ativo"}
  ];
  const audit=[
   {entidade:"clientes",acao:"arquivou_cliente",entidade_id:"a",created_at:"2026-10-08",detalhes:{modo:"arquivado"}},
   {entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"a",created_at:"2026-09-30",detalhes:{de:"ativo",para:"suspenso"}},
   {entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"a",created_at:"2026-10-04",detalhes:{de:"suspenso",para:"cancelado"}},
   {entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"a",created_at:"2026-10-04",detalhes:{de:"cancelado",para:"cancelado"}},
   {entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"b",created_at:"2026-10-06",detalhes:{de:"ativo",para:"cancelado"}}
  ];
  const r=cancellationSummary(clients,audit,2026);
  expect(r.meses[8].cancelados).toBe(1); // cliente cadastrada em setembro e cancelada depois
  expect(r.meses[8].cancelamentosComData).toHaveLength(0);
  expect(r.meses[9].cancelados).toBe(0);
  expect(r.meses[9].cancelamentosComData).toHaveLength(2);
  expect(r.meses[9].cancelamentosComData[0]).toMatchObject({data:"2026-10-04",cliente:"Ana"});
  expect(r.ano.cancelamentosComData).toHaveLength(2);
  expect(r.ano.canceladosSemData).toBe(0);
 });
 it("não usa data de alteração genérica como evidência de cancelamento",()=>{
  const r=cancellationSummary([{id:"x",nome_completo:"X",created_at:"2026-09-25",updated_at:"2026-10-08",status_contrato:"cancelado"}],[],2026);
  expect(r.meses[9].cancelamentosComData).toHaveLength(0);
  expect(r.meses[8].canceladosSemData).toBe(1);
 });
 it("atribui cadastros e eventos ao mês local de Brasília/São Paulo, não ao mês UTC",()=>{
  const clients=[{id:"x",nome_completo:"X",created_at:"2026-10-01T01:15:00Z",status_contrato:"cancelado"}];
  const audit=[{entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"x",created_at:"2026-10-01T02:30:00Z",detalhes:{de:"ativo",para:"cancelado"}}];
  const r=cancellationSummary(clients,audit,2026);
  expect(r.meses[8]).toMatchObject({cancelados:1,taxa:100});
  expect(r.meses[8].cancelamentosComData[0].data).toBe("2026-09-30");
  expect(r.meses[9].cancelados).toBe(0);
 });
 it("não duplica eventos repetidos da mesma cliente no mesmo mês",()=>{
  const clients=[{id:"a",nome_completo:"Ana",created_at:"2026-09-25",status_contrato:"cancelado"}];
  const log=[1,2].map(i=>({entidade:"clientes",acao:"alterou_status_contrato",entidade_id:"a",created_at:"2026-10-0"+i,detalhes:{de:"ativo",para:"cancelado"}}));
  expect(cancellationSummary(clients,log,2026).meses[9].cancelamentosComData).toHaveLength(1);
 });
});