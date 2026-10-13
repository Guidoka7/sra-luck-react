import { describe, expect, it } from "vitest";
import { montarMarketingAnual } from "./marketing-annual";
import type { createServiceSupabaseClient } from "./supabase";

type Entry=Record<string,unknown>;
function mockDb(tables:Record<string,Entry[]>) {
 return {from:(name:string)=>({
  select:()=>{
   let filtered=tables[name]??[];
   const q={
    eq:(col:string,val:unknown)=>{filtered=filtered.filter(row=>row[col]===val);return q;},
    order:()=>({range:async (from:number,to:number)=>({data:filtered.slice(from,to+1),error:null})})
   };
   return q;
  }
 })} as unknown as ReturnType<typeof createServiceSupabaseClient>;
}
function planRows(id:string) {
 return Array.from({length:12},(_,n)=>({
  id:id+"-"+n,cliente_id:id,numero_parcela:n+1,total_parcelas:12,
  status:n<3?"pago":"nao_pago",valor:500,valor_recebido:n<3?500:null,
  data_vencimento:"2026-"+String(n+1).padStart(2,"0")+"-15",
  data_pagamento:n<3?"2026-"+String(n+1).padStart(2,"0")+"-15":null,suspensa:false
 }));
}
describe("Marketing anual da CEO",()=>{
 it("abre 12 meses, calcula 12x -> 8 parcelas e separa entradas, elegibilidade e cirurgias",async()=>{
  const db=mockDb({
   clientes:[{id:"A",nome_completo:"Cliente Exemplo",percentual_minimo_agendar:60,status_contrato:"ativo",status_cirurgia:"agendada",data_atingiu_percentual:null,liberacao_financeira_solicitada_em:null}],
   boletos:planRows("A"),
   agendamentos:[{id:"AG1",cliente_id:"A",data_cirurgia:"2026-12-17",status:"confirmado",created_at:"2026-10-09"}]
  });
  const result=await montarMarketingAnual(db,2026);
  expect(result.meses).toHaveLength(12);
  expect(result.meses[7].solicitacoesPrevistas).toBe(1);
  expect(result.meses[7].solicitacoes[0]).toMatchObject({parcelasNecessarias:8,percentual:60,data:"2026-08-15"});
  expect(result.meses[11].cirurgiasAgendadas).toBe(1);
  expect(result.meses[0].recebimentosConfirmados).toBe(500);
  expect(result.meses[0].recebimentosPrevistos).toBe(0);
  expect(result.meses[11].recebimentosPrevistos).toBe(500);
 });
 it("não conta solicitação efetiva como previsão e não duplica cirurgia repetida",async()=>{
  const db=mockDb({
   clientes:[{id:"A",nome_completo:"Cliente Exemplo",percentual_minimo_agendar:60,status_contrato:"ativo",status_cirurgia:"agendada",liberacao_financeira_solicitada_em:"2026-08-20"}],
   boletos:planRows("A"),
   agendamentos:[1,2].map(n=>({id:"AG"+n,cliente_id:"A",data_cirurgia:"2026-12-17",status:"confirmado"}))
  });
  const result=await montarMarketingAnual(db,2026);
  expect(result.meses.reduce((n,m)=>n+m.solicitacoesPrevistas,0)).toBe(0);
  expect(result.meses[11].cirurgiasAgendadas).toBe(1);
 });
 it("exclui contratos suspensos e personalizações que a regra V46 não pode prever",async()=>{
  const db=mockDb({
   clientes:[{id:"A",nome_completo:"A",percentual_minimo_agendar:70,status_contrato:"ativo"},{id:"B",nome_completo:"B",percentual_minimo_agendar:60,status_contrato:"suspenso"}],
   boletos:[...planRows("A"),...planRows("B")],agendamentos:[]
  });
  const result=await montarMarketingAnual(db,2026);
  expect(result.coverage.regraDiferente).toBe(1);
  expect(result.coverage.foraDaPrevisao).toBe(1);
  expect(result.meses.reduce((n,m)=>n+m.solicitacoesPrevistas,0)).toBe(0);
 });
 it("soma somente cartas de crédito congeladas de cirurgias agendadas e NÃO contabiliza pagamento já confirmado como saída futura",async()=>{
  const base={status_contrato:"ativo",percentual_minimo_agendar:60,liberacao_financeira_solicitada_em:null};
  const db=mockDb({
   clientes:[
    {id:"A",nome_completo:"Ana",status_cirurgia:"agendada",...base},
    {id:"B",nome_completo:"Bia",status_cirurgia:"realizada",...base},
    {id:"C",nome_completo:"Cris",status_cirurgia:"agendada",...base}
   ],
   boletos:[],
   agendamentos:[
    {id:"AG-A",cliente_id:"A",status:"realizado",data_cirurgia:"2026-11-18",valor_contrato_comprometido:25000,pagamento_cirurgia_confirmado_em:null},
    {id:"AG-B",cliente_id:"B",status:"realizado",data_cirurgia:"2026-11-19",valor_contrato_comprometido:19000,pagamento_cirurgia_confirmado_em:"2026-11-01T12:00:00Z"},
    {id:"AG-C",cliente_id:"C",status:"confirmado",data_cirurgia:"2026-11-20",valor_contrato_comprometido:12500,pagamento_cirurgia_confirmado_em:null}
   ]
  });
  const data=await montarMarketingAnual(db,2026);
  const mes=data.meses[10];
  expect(mes.cirurgiasAgendadas).toBe(3);
  expect(mes.liberacoesPrevistas).toBe(37500);
  expect(mes.liberacoesPagas).toBe(19000);
  expect(mes.cirurgiasSemCarta).toBe(0);
  expect(mes.cirurgias.find(x=>x.clienteId==="A")).toMatchObject({valorCartaCredito:25000,pagamentoConfirmado:false});
  expect(mes.cirurgias.find(x=>x.clienteId==="B")).toMatchObject({valorCartaCredito:19000,pagamentoConfirmado:true});
 });
 it("não inventa valor de liberação se o agendamento não tem snapshot da carta",async()=>{
  const db=mockDb({
   clientes:[{id:"A",nome_completo:"Ana",status_contrato:"ativo",status_cirurgia:"agendada",valor_contrato:50000}],
   boletos:[],
   agendamentos:[{id:"AG-A",cliente_id:"A",status:"confirmado",data_cirurgia:"2026-12-20",valor_contrato_comprometido:null}]
  });
  const m=(await montarMarketingAnual(db,2026)).meses[11];
  expect(m.liberacoesPrevistas).toBe(0);
  expect(m.cirurgiasSemCarta).toBe(1);
  expect(m.cirurgias[0].valorCartaCredito).toBe(null);
 });
 it("evita compromisso duplicado ao reagendar cirurgia para outro mês; usa reserva mais recente",async()=>{
  const db=mockDb({
   clientes:[{id:"A",nome_completo:"Ana",status_contrato:"ativo",status_cirurgia:"agendada"}],
   boletos:[],
   agendamentos:[
    {id:"A-old",cliente_id:"A",status:"confirmado",data_cirurgia:"2026-10-15",valor_contrato_comprometido:30000,cirurgia_escolhida_em:"2026-06-10T12:00:00Z"},
    {id:"A-new",cliente_id:"A",status:"confirmado",data_cirurgia:"2026-12-17",valor_contrato_comprometido:32000,cirurgia_escolhida_em:"2026-10-07T12:00:00Z"},
   ]
  });
  const m=(await montarMarketingAnual(db,2026)).meses;
  expect(m[9].liberacoesPrevistas).toBe(0);
  expect(m[11].liberacoesPrevistas).toBe(32000);
  expect(m[11].cirurgiasAgendadas).toBe(1);
 });
});
