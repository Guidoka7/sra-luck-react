import { describe, expect, it } from "vitest";
import { montarMarketingAnual } from "./marketing-annual";
import type { createServiceSupabaseClient } from "./supabase";

type Entry=Record<string,unknown>;
function mockDb(tables:Record<string,Entry[]>) {
 return {from:(name:string)=>({
  select:()=>({
   order:()=>({
    range:async (from:number,to:number)=>({data:(tables[name]??[]).slice(from,to+1),error:null})
   })
  })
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
});
