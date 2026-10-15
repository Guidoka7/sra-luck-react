import {describe,it,expect} from "vitest";
import type {MarketingMonth} from "../../../worker/marketing-annual";
import {monthlySurgeryFinance,monthlyEligibility,totalLiberacoesDoMes} from "./marketing-context-charts";
const blank=():MarketingMonth=>({mes:"2027-01",recebimentosPrevistos:0,recebimentosConfirmados:0,vencidos:0,solicitacoesPrevistas:0,cirurgiasAgendadas:0,liberacoesPrevistas:0,liberacoesPagas:0,cirurgiasSemCarta:0,recebimentos:[],solicitacoes:[],cirurgias:[]});
describe("Marketing: gráficos financeiros contextuais",()=>{
 it("inclui cartas já pagas no total do mês e no acumulado anual sem mudar saídas pendentes",()=>{
  const janeiro=blank();janeiro.liberacoesPrevistas=44000;janeiro.liberacoesPagas=20000;
  const fevereiro=blank();fevereiro.mes="2027-02";fevereiro.liberacoesPrevistas=12500;
  const meses=[janeiro,fevereiro,...Array.from({length:10},(_,i)=>({...blank(),mes:`2027-${String(i+3).padStart(2,"0")}`}))];
  expect(totalLiberacoesDoMes(janeiro)).toBe(64000);
  expect(meses.reduce((acc,mes)=>acc+totalLiberacoesDoMes(mes),0)).toBe(76500);
  expect(janeiro.liberacoesPrevistas).toBe(44000);
  expect(janeiro.liberacoesPagas).toBe(20000);
 });
 it("contabiliza uma carta já paga mesmo sem liberações pendentes e mantém meses vazios zerados",()=>{
  const mes=blank();mes.liberacoesPagas=20000;
  expect(totalLiberacoesDoMes(mes)).toBe(20000);
  expect(totalLiberacoesDoMes(blank())).toBe(0);
 });
 it("separa recebimentos confirmados e a vencer de liberação prevista e carta já paga",()=>{
  const m=blank();
  m.recebimentos=[
    {id:"p",clienteId:"A",cliente:"Ana",parcela:1,valor:650,data:"2027-01-04",situacao:"confirmado"},
    {id:"f",clienteId:"B",cliente:"Bia",parcela:1,valor:350,data:"2027-01-30",situacao:"previsto"},
    {id:"a",clienteId:"C",cliente:"Cris",parcela:1,valor:900,data:"2027-01-03",situacao:"vencido"}
  ];
  m.cirurgias=[
    {agendamentoId:"1",clienteId:"A",cliente:"Ana",data:"2027-01-15",status:"agendada",valorCartaCredito:24000,pagamentoConfirmado:false},
    {agendamentoId:"2",clienteId:"B",cliente:"Bia",data:"2027-01-21",status:"agendada",valorCartaCredito:20000,pagamentoConfirmado:true}
  ];
  expect(monthlySurgeryFinance(m)).toMatchObject({
    received:650,incomingForecast:350,pending:24000,paid:20000,
    coveredProjection:1000,coverageDifference:-23000,bookedCount:2,pendingBookedCount:1,paidBookedCount:1,missingCredits:0,maxValue:24000
  });
 });
 it("sinaliza cartas sem snapshot em vez de inventar saída",()=>{
  const m=blank();
  m.cirurgias=[{agendamentoId:"3",clienteId:"A",cliente:"Ana",data:"2027-01-15",status:"agendada",valorCartaCredito:null,pagamentoConfirmado:false}];
  const p=monthlySurgeryFinance(m);
  expect(p.missingCredits).toBe(1);
  expect(p.pending).toBe(0);
  expect(p.coverageDifference).toBe(0);
 });
 it("não cria escala infinita e mantém projeção de mês vazio legível",()=>{
  const p=monthlySurgeryFinance(blank());
  expect(p.maxValue).toBe(1);
  expect(p.pending).toBe(0);
  expect(p.coverageDifference).toBe(0);
 });
 it("distribui clientes elegíveis entre no ritmo e em risco",()=>{
  const m=blank();
  const common={plano:12,parcelasPagas:4,parcelasNecessarias:8,percentual:60,qualidade:"cronograma" as const};
  m.solicitacoes=[
   {clienteId:"A",cliente:"Ana",data:"2027-01-15",situacao:"no_ritmo",...common},
   {clienteId:"B",cliente:"Bia",data:"2027-01-16",situacao:"em_risco",...common},
   {clienteId:"C",cliente:"Cris",data:"2027-01-17",situacao:"em_risco",...common}
  ];
  expect(monthlyEligibility(m)).toMatchObject({onTrack:1,atRisk:2,total:3});
  expect(monthlyEligibility(m).atRiskPct).toBeCloseTo(66.6666666667);
  expect(monthlyEligibility(blank())).toMatchObject({onTrack:0,atRisk:0,total:0,atRiskPct:0});
 });
});