import { describe, expect, it } from "vitest";
import { normalizarDealRd } from "./rd-station-readonly";
import { aplicarMapeamento } from "./crm-importacao";
import { PADRAO_CRM } from "./integracoes-registro";
import { modalidadeComprovada, validarGeografiaDoPerfil } from "./cliente-geografia";
import { agruparLocalizacao, agruparNegociosRd } from "./admin-marketing-ecosystem";

const campo="tipo-de-agendamento-presencial-ou-online";
const origem=`deal:${campo}`;
type Modalidade="Online"|"Presencial"|null;

/**
 * QA end-to-end controlado sem banco externo: evento RD artificial -> venda
 * normalizada -> cliente cadastrado pelo fluxo -> agregação Marketing.
 * Nenhum CPF, cliente real ou token é usado; sem chamadas de rede e sem writes.
 */
function cadeiaQA(modo:Modalidade,uf="DF",cidade="Brasília",codigo="5300108"){
 const deal={id:"rd-fixture-"+(modo||"sem"),pipeline_id:"pipeline-qa",
   status:"won",total_price:18000,created_at:"2026-10-12T12:00:00Z",
   custom_fields:{[campo]:modo}};
 const snapshot=normalizarDealRd(deal);
 if(!snapshot)throw Error("Snapshot RD inválido");
 const mapa={...PADRAO_CRM.mapeamento,tipo_venda:origem};
 const config={...PADRAO_CRM,mapeamento:mapa,
   funis:[{pipelineId:"pipeline-qa",etapas:[],mapeamento:mapa}]};
 const venda=aplicarMapeamento(snapshot,deal,undefined,config);
 // O registro do cliente copia a modalidade comprovada, não o corpo HTTP de cadastro.
 const clienteModalidade=modalidadeComprovada(venda.tipo_venda);
 const local=validarGeografiaDoPerfil({ufOrigem:uf,cidadeOrigem:cidade,municipioIbge:codigo});
 if(!local.ok)throw Error(local.erro);
 const cliente={...local.patch,modalidade_venda:clienteModalidade,valor_contrato:18000,ativo:true};
 return {venda,cliente};
}

describe("QA end-to-end RD -> venda -> perfil da cliente -> Marketing (fixtures)",()=>{
 it("Presencial percorre toda a cadeia e aparece na cidade declarada",()=>{
  const {venda,cliente}=cadeiaQA("Presencial");
  expect(venda.tipo_venda).toBe("Presencial");
  expect(cliente.modalidade_venda).toBe("presencial");
  const map=agruparLocalizacao([cliente]);
  expect(map.pontos).toEqual([{uf:"DF",cidade:"Brasília",municipioIbge:"5300108",
    clientes:1,online:0,presencial:1,semModalidade:0}]);
 });
 it("Online é contabilizado separadamente, mesmo com dois cadastros na mesma cidade",()=>{
  const online=cadeiaQA("Online");
  const presencial=cadeiaQA("Presencial");
  const map=agruparLocalizacao([online.cliente,presencial.cliente]);
  expect(map.pontos).toHaveLength(1);
  expect(map.pontos[0]).toMatchObject({clientes:2,online:1,presencial:1,semModalidade:0});
 });
 it("campo ausente continua vazio, sem inventar modalidade",()=>{
  const {venda,cliente}=cadeiaQA(null);
  expect(venda.tipo_venda).toBeNull();
  expect(cliente.modalidade_venda).toBeNull();
  expect(agruparLocalizacao([cliente]).pontos[0]).toMatchObject({online:0,presencial:0,semModalidade:1});
 });
 it("cidade ausente não gera ponto mesmo com RD e carta",()=>{
  const {cliente}=cadeiaQA("Online","","");
  const grouped=agruparLocalizacao([cliente]);
  expect(grouped.pontos).toHaveLength(0);
  expect(grouped.cobertura.semLocalizacao).toBe(1);
 });
 it("negócios RD são indicadores separados do mapa de clientes",()=>{
  const one=cadeiaQA("Online");
  const sale={rd_station_id:"rd-sale-qa",rd_status:"won",
    origem_venda:"Campanha QA",campanha_local:"Região QA",tipo_venda:one.venda.tipo_venda,
    valor_contrato:18000};
  const report=agruparNegociosRd([sale,sale,{...sale,rd_station_id:"rd-lost-qa",rd_status:"lost"}]);
  expect(report.cobertura.negociosGanhos).toBe(1);
  expect(report.registros[0].modalidade).toBe("online");
  expect(report.registros[0].valorDeclarado).toBe(18000);
  // Venda ganha no RD não cria automaticamente um cliente no mapa.
  expect(agruparLocalizacao([]).pontos).toHaveLength(0);
 });
});
