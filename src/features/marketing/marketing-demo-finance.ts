/** Carteira de parcelas inteiramente sintética, exclusiva de desenvolvimento/Preview.
 * Os valores são fechados em centavos. Nenhuma função chama API operacional,
 * gera boleto, registra baixa real ou altera CRM/Supabase.
 */
import { hojeSaoPaulo } from "../../lib/dataCivil";
import { DEMO_CLIENTS, demoAllowed, type DemoClient } from "./marketing-demo-data";

export type DemoParcela = {
 numero: number;
 vencimento: string;
 valorCentavos: number;
 pago: boolean;
 situacao: "paga" | "vencida" | "a_vencer";
};
export type DemoPagamentoOverrides = Record<string, boolean>;
const STORAGE_KEY = "sra-luck-demo-finance-overrides-v1";
const moneyCents = (valor: number) => Math.round(valor * 100);
export const moedaDemo = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});

function chaveParcela(id: string, numero: number) { return id + ":" + numero; }
function diaCivil(y: number, m: number, d: number) {
 return new Date(Date.UTC(y, m, d)).toISOString().slice(0,10);
}
function vencimentoMensal(dataFechamento: string, parcela: number) {
 const [ano, mes, dia] = dataFechamento.split("-").map(Number);
 const indiceMes = mes - 1 + parcela;
 const ultimoDia = new Date(Date.UTC(ano, indiceMes + 1, 0)).getUTCDate();
 return diaCivil(ano, indiceMes, Math.min(dia, ultimoDia));
}
export function parcelasDemo(cliente: DemoClient, alteracoes: DemoPagamentoOverrides = {}, referencia = hojeSaoPaulo()): DemoParcela[] {
 const total = moneyCents(cliente.valorContrato);
 const base = Math.floor(total / cliente.parcelasTotal);
 const sobra = total - base * cliente.parcelasTotal;
 return Array.from({length:cliente.parcelasTotal},(_,index)=>{
  const numero = index + 1;
  const vencimento = vencimentoMensal(cliente.fechadoEm, numero);
  const identificador = chaveParcela(cliente.id, numero);
  const pago = Object.prototype.hasOwnProperty.call(alteracoes, identificador)
   ? alteracoes[identificador] === true : numero <= cliente.parcelasPagas;
  return {numero, vencimento, valorCentavos:base + (index < sobra ? 1 : 0), pago,
   situacao:pago?"paga":vencimento<referencia?"vencida":"a_vencer"};
 });
}
export function resumoFinanceiroDemo(cliente: DemoClient, alteracoes: DemoPagamentoOverrides = {}, referencia?: string) {
 const parcelas = parcelasDemo(cliente,alteracoes,referencia);
 const pagoCentavos = parcelas.filter(x=>x.pago).reduce((n,x)=>n+x.valorCentavos,0);
 const totalCentavos = moneyCents(cliente.valorContrato);
 return {
  parcelas, totalCentavos, pagoCentavos,
  abertoCentavos:totalCentavos-pagoCentavos,
  pagas:parcelas.filter(x=>x.pago).length,
  vencidas:parcelas.filter(x=>x.situacao==="vencida").length,
  proxima:parcelas.find(x=>!x.pago)??null
 };
}
export function carregarSimulacoesFinanceiras(): DemoPagamentoOverrides {
 if(!demoAllowed())return {};
 try {
  const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY)??"{}") as unknown;
  if(!raw || typeof raw!=="object" || Array.isArray(raw))return {};
  const allowedIds = new Map(DEMO_CLIENTS.map(c=>[c.id,c.parcelasTotal]));
  const clean:DemoPagamentoOverrides={};
  for(const [k,v] of Object.entries(raw)){
   const match = /^(DEMO-\d{4}):(\d{1,3})$/.exec(k);
   if(match && typeof v==="boolean" && Number(match[2])>=1 && Number(match[2])<= (allowedIds.get(match[1])??0)) clean[k]=v;
  }
  return clean;
 }catch{return {};}
}
export function registrarBaixaSimulada(cliente: DemoClient, parcela: number, pago: boolean): boolean {
 if(!demoAllowed() || !DEMO_CLIENTS.some(c=>c.id===cliente.id) || !Number.isInteger(parcela) || parcela<1 || parcela>cliente.parcelasTotal)return false;
 try {
  const next = carregarSimulacoesFinanceiras();
  next[chaveParcela(cliente.id,parcela)] = pago;
  window.localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
  window.dispatchEvent(new Event("sra-luck:demo-finance-changed"));
  return true;
 }catch{return false;}
}
export function limparBaixasSimuladas(): boolean {
 if(!demoAllowed())return false;
 try{
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event("sra-luck:demo-finance-changed"));
  return true;
 }catch{return false;}
}
