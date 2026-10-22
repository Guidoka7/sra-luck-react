import { describe,expect,it } from "vitest";
import { agendaDoFluxo, pendenciasParaFluxo, type FatosFluxo } from "./revisaoGuiadaFluxo";

const vazio:FatosFluxo={
  parcelasPagas:0,parcelasNecessarias:3,solicitacaoFinanceira:false,
  statusRevisaoFinanceira:"pendente",custeioEscolhido:false,termosAtivos:false,
  assinaturaConfirmada:false,quitacaoConfirmada:false,agendaCirurgicaLiberada:false,
  cirurgiaAgendada:false,previsaoConfirmada:false,
};
describe("revisão guiada por fatos reais",()=>{
 it("ao avançar de parcelas para cirurgia exige todos os marcos que faltam",()=>{
   const p=pendenciasParaFluxo("agenda_cirurgia",vazio);
   expect(p.map(x=>x.id)).toEqual(["parcelas","solicitacao","levantamento","custeio","termos","previsao","comparecimento","quitacao","liberacao_cirurgica"]);
   expect(p.every(x=>!x.concluida)).toBe(true);
 });
 it("não exige assinar nem quitar para apenas agendar os termos",()=>{
   const p=pendenciasParaFluxo("data",vazio);
   expect(p.map(x=>x.id)).toEqual(["parcelas","solicitacao","levantamento","custeio"]);
 });
 it("visibilidade e liberação são independentes, mesmo quando o Admin deseja exibir",()=>{
   expect(agendaDoFluxo("agenda_cirurgia",vazio)).toMatchObject({alvo:"cirurgia",liberada:false,podeMostrar:true});
   expect(agendaDoFluxo("data",{...vazio,statusRevisaoFinanceira:"aprovada",custeioEscolhido:true,agendaTermosLiberada:true})).toMatchObject({alvo:"termos",liberada:true});
   expect(agendaDoFluxo("agenda_cirurgia",{...vazio,assinaturaConfirmada:true,quitacaoConfirmada:true,agendaCirurgicaLiberada:true})).toMatchObject({alvo:"cirurgia",liberada:true});
 });
 it("não considera saldo quitado com mero pagamento pendente",()=>{
   const p=pendenciasParaFluxo("prazo_cirurgia",{...vazio,assinaturaConfirmada:true});
   expect(p.find(x=>x.id==="comparecimento")?.concluida).toBe(true);
   expect(p.find(x=>x.id==="quitacao")?.concluida).toBe(false);
 });
});