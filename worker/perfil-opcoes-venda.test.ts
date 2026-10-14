import { describe, expect, it } from "vitest";
import { montarOpcoesVenda } from "./perfil-opcoes-venda";
import { BANCOS_PERFIL, unirOpcoesVenda, validarCamposVenda } from "../src/lib/opcoesVenda";
describe("Opções reais do perfil de venda",()=>{
 it("combina responsáveis e campos de vendedora do CRM, sem confundir IDs ou outros campos",()=>{
  const crm={funis:[{filtros:[
   {fonte:"deal_field:owner_id",valores:[{valor:"rd-1",rotulo:"Amanda"}]},
   {fonte:"deal:vendedora-que-realizou-a-reuniao",valores:[{valor:"Camila",rotulo:"Camila"}]},
   {fonte:"deal_field:source_id",valores:[{valor:"source-1",rotulo:"Indicação"}]},
   {fonte:"deal_field:campaign_id",valores:[{valor:"campaign-1",rotulo:"Black"}]},
   {fonte:"deal:nome-sdr-1",valores:[{rotulo:"SDR isolada"}]}
  ]}]};
  const r=montarOpcoesVenda(crm,[{dados:{tipo:"banco",nome:"Banco novo"}},{dados:{tipo:"vendedora",nome:"Letícia"}}],[{banco:"BRB",consultora:"amanda",origem_venda:"Origem manual"}]);
  expect(r.bancos).toEqual([...BANCOS_PERFIL,"Banco novo"]);
  expect(r.vendedoras).toEqual(["Amanda","Camila","Letícia"]);
  expect(r.origens).toEqual(["Indicação","Black","Origem manual"]);
 });
 it("mantém os bancos solicitados separados e deduplica variações de escrita",()=>{
  expect(unirOpcoesVenda(["Sicredi","Sicredi Luck","BRB","BRB Online","Gerencia"," gerência "])).toEqual(["Sicredi","Sicredi Luck","BRB","BRB Online","Gerencia"]);
 });
 it("edição parcial preserva campos ausentes e permite apagar uma opção",()=>{
  expect(validarCamposVenda({origemVenda:" Black "})).toEqual({patch:{origem_venda:"Black"}});
  expect(validarCamposVenda({banco:"",consultora:null})).toEqual({patch:{banco:null,consultora:null}});
  expect(validarCamposVenda({})).toEqual({patch:{}});
 });
 it("rejeita objetos, texto excessivo e controles antes de gravar",()=>{
  for(const banco of [{nome:"BRB"},"a".repeat(241),"BRB\nOnline"]){expect(validarCamposVenda({banco}).erro).toBeTruthy();}
 });
});
