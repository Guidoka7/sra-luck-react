import { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3, CircleDollarSign, CalendarDays, FileText, Search, ShieldCheck, Users, WalletCards, RotateCcw } from "lucide-react";
import { DEMO_CLIENTS, DEMO_LABEL, demoFilteredClients, type DemoClient } from "./marketing-demo-data";
import { carregarSimulacoesFinanceiras, limparBaixasSimuladas, moedaDemo, registrarBaixaSimulada, resumoFinanceiroDemo } from "./marketing-demo-finance";
import "./marketing-demo-operations.css";
import DemoAgendaPanel from "./DemoAgendaPanel";

type Section="geral"|"financeiro"|"agenda";
const n=(x:number)=>x.toLocaleString("pt-BR");
const tabs:{id:Section;name:string;Icon:typeof Users}[]=[
 {id:"geral",name:"Visão geral",Icon:BarChart3},
 {id:"financeiro",name:"Financeiro",Icon:WalletCards},
 {id:"agenda",name:"Jornada",Icon:CalendarDays},
];
const statusName:Record<DemoClient["situacao"],string>={
 ativo:"Ativo",inadimplente:"Inadimplente",cancelado:"Cancelado",suspenso:"Suspenso",negativado:"Negativado",aguardando_financeiro:"Aguardando financeiro",
};
const dataBR=(value:string)=>value.split("-").reverse().join("/");
function Metric({label,value,description}:{label:string;value:string;description:string}){
 return <div className="demo-op-metric"><small>{label}</small><strong>{value}</strong><span>{description}</span></div>;
}
function lerClienteDaUrl(){
 if(typeof window==="undefined")return "";
 return new URLSearchParams(window.location.search).get("cliente")??"";
}
export default function DemoOperationsView({section}:{section:Section}){
 const [ano,setAno]=useState("todos"),[search,setSearch]=useState("");
 const [selectedId,setSelectedId]=useState(lerClienteDaUrl);
 const [revision,setRevision]=useState(0);
 const overrides=useMemo(()=>carregarSimulacoesFinanceiras(),[revision]);
 const all=useMemo(()=>demoFilteredClients({ano:ano==="todos"?null:Number(ano),search}),[ano,search]);
 const invoice=useMemo(()=>all.map(c=>({...c,financeiro:resumoFinanceiroDemo(c,overrides)})),[all,overrides]);
 const soma=(f:(c:typeof invoice[number])=>number)=>invoice.reduce((v,c)=>v+f(c),0);
 const counts={
  ativos:invoice.filter(c=>c.situacao==="ativo").length,
  inadimplentes:invoice.filter(c=>c.situacao==="inadimplente").length,
  cancelados:invoice.filter(c=>c.situacao==="cancelado").length,
  suspensos:invoice.filter(c=>c.situacao==="suspenso").length,
  negativados:invoice.filter(c=>c.situacao==="negativado").length
 };
 const cliente=DEMO_CLIENTS.find(c=>c.id===selectedId)??null;
 const detalhe=cliente?resumoFinanceiroDemo(cliente,overrides):null;
 function selecionarCliente(id:string){
  setSelectedId(id);
  const url=new URL(window.location.href);
  if(id)url.searchParams.set("cliente",id);else url.searchParams.delete("cliente");
  window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
 }
 function simularPagamento(numero:number,pago:boolean){
  if(!cliente)return;
  if(registrarBaixaSimulada(cliente,numero,pago))setRevision(x=>x+1);
 }
 function resetarSimulacao(){
  if(!window.confirm(`Limpar apenas as baixas simuladas deste navegador? Os ${DEMO_CLIENTS.length} contratos fictícios padrão continuarão disponíveis em DEMO. Nenhum dado real será afetado.`))return;
  if(limparBaixasSimuladas())setRevision(x=>x+1);
 }
 return <main className="demo-op-page">
  <header className="demo-op-header">
   <div><span className="demo-op-kicker">SRA. LUCK · DADOS SINTÉTICOS</span>
   <h1>{section==="geral"?"Visão geral":section==="financeiro"?"Financeiro":"Jornada comercial"}</h1>
   <p>Mesma carteira fictícia no cadastro, financeiro e mapa. Nenhum registro desta página pertence à base de clientes da empresa.</p></div>
   <a href="/admin/marketing/mapeamento-vendas?demo=1">Visualizar no mapa <ArrowUpRight size={16}/></a>
  </header>
  <div className="demo-op-alert"><ShieldCheck size={17}/><span>{DEMO_LABEL} · Parcelas e baixas simuladas somente no navegador. Sem boletos, transações, cobranças ou integração bancária.</span></div>
  <nav className="demo-op-tabs" aria-label="Áreas simuladas">
   {tabs.map(({id,name,Icon})=><a key={id} href={id==="geral"?"/admin/visao-geral?demo=1":id==="financeiro"?"/admin/financeiro?demo=1":"/admin/agenda?demo=1"} className={section===id?"selected":""}><Icon size={16}/>{name}</a>)}
   <a href="/admin/clientes?demo=1"><Users size={16}/>Clientes e contratos</a>
   {section==="financeiro"&&<a href="/admin/financeiro">Sair da demonstração <ArrowUpRight size={13}/></a>}
  </nav>
  <div className="demo-op-filters">
   <label>Fechamento <select value={ano} onChange={e=>setAno(e.target.value)}><option value="todos">Todos os anos</option>{[2026,2025,2024,2023,2022].map(y=><option value={y} key={y}>{y}</option>)}</select></label>
   <label className="demo-op-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar cliente fictícia, contrato ou cidade..." aria-label="Pesquisar dados de demonstração"/></label>
  </div>
  <section className="demo-op-metrics" aria-label="Indicadores fictícios">
   <Metric label="CLIENTES FICTÍCIAS" value={n(all.length)} description="Base demonstrativa compartilhada"/>
   <Metric label="VALOR CONTRATADO FICTÍCIO" value={moedaDemo(soma(c=>c.financeiro.totalCentavos))} description="Não representa receita ou caixa reais"/>
   <Metric label="VALOR PAGO SIMULADO" value={moedaDemo(soma(c=>c.financeiro.pagoCentavos))} description="Sem baixa real ou emissão de recibo"/>
   <Metric label="VALOR EM ABERTO FICTÍCIO" value={moedaDemo(soma(c=>c.financeiro.abertoCentavos))} description={n(soma(c=>c.financeiro.vencidas))+" parcelas vencidas na simulação"}/>
  </section>
  <div className="demo-op-grid">
   <section className="demo-op-card"><div className="demo-op-card-title"><BarChart3 size={18}/><div><small>COMPOSIÇÃO DA CARTEIRA</small><h2>Situação contratual</h2></div></div>
    <div className="demo-op-bars">{Object.entries(counts).map(([s,q])=><div className="demo-op-bar" key={s}><span>{s==="ativos"?"Ativos":s==="cancelados"?"Cancelados":s==="suspensos"?"Suspensos":s==="inadimplentes"?"Inadimplentes":"Negativados"}</span><i><b style={{width:`${all.length?100*q/all.length:0}%`}}/></i><strong>{n(q)}</strong></div>)}</div>
    <p>Situações de contrato simuladas para testar filtros e telas; não correspondem a eventos financeiros reais.</p>
   </section>
   <section className="demo-op-card"><div className="demo-op-card-title"><CircleDollarSign size={18}/><div><small>PARCELAS DEMONSTRATIVAS</small><h2>Acompanhamento financeiro</h2></div></div>
    <div className="demo-op-split"><span><small>Parcelas quitadas (demo)</small><strong>{n(soma(c=>c.financeiro.pagas))}</strong></span>
     <span><small>Parcelas vencidas (demo)</small><strong>{n(soma(c=>c.financeiro.vencidas))}</strong></span></div>
    <p>Valores calculados sem arredondamento acumulado: a soma de todas as parcelas de cada contrato corresponde exatamente ao valor contratado.</p>
   </section>
  </div>
  {section==="agenda"&&<DemoAgendaPanel/>}
  <section className="demo-op-card demo-op-list">
  <div className="demo-op-list-head"><div><small>{section==="agenda"?"JORNADA FICTÍCIA":"CARTEIRA FICTÍCIA"}</small>
    <h2>{section==="financeiro"?"Financeiro por cliente e contrato":section==="agenda"?"Etapas da jornada":"Clientes e contratos em acompanhamento"}</h2></div>
    <a href="/admin/clientes?demo=1"><FileText size={14}/> Abrir cadastro fictício <ArrowUpRight size={13}/></a>
   </div>
   <div className="demo-op-table-wrap"><table><thead><tr><th>Cliente</th><th>Município</th><th>Contrato</th><th>Parcelas pagas</th><th>Situação</th><th>Detalhes</th></tr></thead>
    <tbody>{invoice.map(c=><tr key={c.id}><td>{c.nome}<small>{c.id}</small></td><td>{c.municipio}/{c.uf}</td><td>{moedaDemo(c.financeiro.totalCentavos)}</td><td>{c.financeiro.pagas}/{c.parcelasTotal}</td><td>{statusName[c.situacao]}</td>
      <td><button className="demo-op-open" type="button" onClick={()=>selecionarCliente(c.id)}>Ver parcelas <ArrowUpRight size={13}/></button></td></tr>)}</tbody></table></div>
   <footer>{n(invoice.length)} contratos fictícios exibidos. Selecione uma cliente para visualizar todas as parcelas e simular pagamentos localmente.</footer>
  </section>
  {section==="financeiro"&&cliente&&detalhe&&<section className="demo-op-card demo-op-detail" aria-label="Extrato financeiro fictício da cliente">
   <div className="demo-op-detail-heading"><div><span className="demo-op-kicker">FICHA FINANCEIRA · SIMULAÇÃO</span><h2>{cliente.nome}</h2>
    <p>{cliente.id} · {cliente.municipio}/{cliente.uf} · {cliente.modalidade}</p></div><button type="button" className="demo-op-open" onClick={()=>selecionarCliente("")}>Fechar extrato</button></div>
   <div className="demo-op-detail-stats">
    <Metric label="CONTRATO" value={moedaDemo(detalhe.totalCentavos)} description={dataBR(cliente.fechadoEm)}/>
    <Metric label="PAGO (SIMULADO)" value={moedaDemo(detalhe.pagoCentavos)} description={n(detalhe.pagas)+" parcelas fictícias"}/>
    <Metric label="SALDO FICTÍCIO" value={moedaDemo(detalhe.abertoCentavos)} description={n(detalhe.vencidas)+" vencida(s) na simulação"}/>
   </div>
   <div className="demo-op-installment-head"><h3>Parcelas da cliente ({cliente.parcelasTotal})</h3>
    <button type="button" onClick={resetarSimulacao}><RotateCcw size={14}/> Limpar baixas simuladas</button></div>
   <p className="demo-op-disclaimer">Os botões registram apenas uma simulação local no navegador. Não há cobrança, Pix, boleto, recibo, integração bancária ou baixa de parcela real.</p>
   <div className="demo-op-table-wrap demo-op-installment-scroll"><table><thead><tr><th>Nº</th><th>Vencimento fictício</th><th>Valor exato</th><th>Status de teste</th><th>Simular</th></tr></thead>
    <tbody>{detalhe.parcelas.map(p=><tr key={p.numero}><td>{p.numero}/{cliente.parcelasTotal}</td><td>{dataBR(p.vencimento)}</td><td>{moedaDemo(p.valorCentavos)}</td>
     <td><span className={`demo-op-parcel-status ${p.situacao}`}>{p.situacao==="paga"?"Paga (demo)":p.situacao==="vencida"?"Vencida (demo)":"A vencer"}</span></td>
     <td><button type="button" className="demo-op-open" onClick={()=>simularPagamento(p.numero,!p.pago)}>{p.pago?"Desfazer baixa de teste":"Simular pagamento"}</button></td>
    </tr>)}</tbody></table></div>
   <a className="demo-op-client-link" href={`/admin/clientes?demo=1&cliente=${encodeURIComponent(cliente.id)}`}>Voltar ao cadastro fictício desta cliente <ArrowUpRight size={14}/></a>
  </section>}
 </main>;
}
