import { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3, CircleDollarSign, CalendarDays, FileText, Search, ShieldCheck, Users, WalletCards } from "lucide-react";
import { DEMO_CLIENTS, DEMO_LABEL, demoFilteredClients, type DemoClient } from "./marketing-demo-data";
import "./marketing-demo-operations.css";

type Section="geral"|"financeiro"|"agenda";
const brl=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const n=(x:number)=>x.toLocaleString("pt-BR");
const tabs:{id:Section;name:string;Icon:typeof Users}[]=[
 {id:"geral",name:"Visão geral",Icon:BarChart3},
 {id:"financeiro",name:"Financeiro",Icon:WalletCards},
 {id:"agenda",name:"Jornada",Icon:CalendarDays},
];
const statusName:Record<DemoClient["situacao"],string>={
 ativo:"Ativo",cancelado:"Cancelado",suspenso:"Suspenso",negativado:"Negativado",aguardando_financeiro:"Aguardando financeiro",
};
function Metric({label,value,description}:{label:string;value:string;description:string}){
 return <div className="demo-op-metric"><small>{label}</small><strong>{value}</strong><span>{description}</span></div>;
}
export default function DemoOperationsView({section}:{section:Section}){
 const [ano,setAno]=useState("todos"),[search,setSearch]=useState("");
 const all=useMemo(()=>demoFilteredClients({ano:ano==="todos"?null:Number(ano),search}),[ano,search]);
 const invoice=useMemo(()=>all.map(c=>({
  ...c,valorPago:Math.min(c.valorContrato,Math.round((c.valorContrato/c.parcelasTotal)*c.parcelasPagas*100)/100),
  emAberto:Math.max(0,c.parcelasTotal-c.parcelasPagas)
 })),[all]);
 const soma=(f:(c:typeof invoice[number])=>number)=>invoice.reduce((v,c)=>v+f(c),0);
 const counts={ativos:invoice.filter(c=>c.situacao==="ativo").length,cancelados:invoice.filter(c=>c.situacao==="cancelado").length,suspensos:invoice.filter(c=>c.situacao==="suspenso").length,negativados:invoice.filter(c=>c.situacao==="negativado").length};
 return <main className="demo-op-page">
  <header className="demo-op-header"><div><span className="demo-op-kicker">SRA. LUCK · DADOS SINTÉTICOS</span><h1>{section==="geral"?"Visão geral":section==="financeiro"?"Financeiro":"Jornada comercial"}</h1><p>Ambiente de demonstração com a mesma carteira fictícia do mapa de vendas e cadastro. Não é o banco de clientes da empresa.</p></div><a href="/admin/marketing/mapeamento-vendas?demo=1">Visualizar no mapa <ArrowUpRight size={16}/></a></header>
  <div className="demo-op-alert"><ShieldCheck size={17}/><span>{DEMO_LABEL} · Leitura e simulação apenas. Nenhum boleto, cobrança, agendamento ou lançamento será gerado.</span></div>
  <nav className="demo-op-tabs" aria-label="Áreas simuladas">{tabs.map(({id,name,Icon})=><a key={id} href={id==="geral"?"/admin/visao-geral?demo=1":id==="financeiro"?"/admin/financeiro?demo=1":"/admin/agenda?demo=1"} className={section===id?"selected":""}><Icon size={16}/>{name}</a>)}<a href="/admin/clientes?demo=1"><Users size={16}/>Clientes e contratos</a></nav>
  <div className="demo-op-filters"><label>Fechamento <select value={ano} onChange={e=>setAno(e.target.value)}><option value="todos">Todos os anos</option>{[2026,2025,2024,2023,2022].map(y=><option value={y} key={y}>{y}</option>)}</select></label><label className="demo-op-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar cliente fictícia, contrato ou cidade..." aria-label="Pesquisar dados de demonstração"/></label></div>
  <section className="demo-op-metrics" aria-label="Indicadores fictícios">
   <Metric label="CLIENTES FICTÍCIAS" value={n(all.length)} description="27 estados quando sem filtros"/>
   <Metric label="VALOR CONTRATADO SIMULADO" value={brl(soma(c=>c.valorContrato))} description="Não representa receita ou caixa reais"/>
   <Metric label="PARCELAS PAGAS SIMULADAS" value={n(soma(c=>c.parcelasPagas))} description="Quantidade de parcelas, sem baixa real"/>
   <Metric label="PARCELAS EM ABERTO" value={n(soma(c=>c.emAberto))} description="Saldo de parcelas hipotético"/>
  </section>
  <div className="demo-op-grid">
   <section className="demo-op-card"><div className="demo-op-card-title"><BarChart3 size={18}/><div><small>COMPOSIÇÃO DA CARTEIRA</small><h2>Situação contratual</h2></div></div>
    <div className="demo-op-bars">{Object.entries(counts).map(([s,q])=><div className="demo-op-bar" key={s}><span>{s==="ativos"?"Ativos":s==="cancelados"?"Cancelados":s==="suspensos"?"Suspensos":"Negativados"}</span><i><b style={{width:`${all.length?100*q/all.length:0}%`}}/></i><strong>{n(q)}</strong></div>)}</div>
    <p>Simulações de status para inspeção de filtros, cartões, jornadas e relatórios.</p>
   </section>
   <section className="demo-op-card"><div className="demo-op-card-title"><CircleDollarSign size={18}/><div><small>PARCELAS DEMONSTRATIVAS</small><h2>Acompanhamento financeiro</h2></div></div>
    <div className="demo-op-split"><span><small>Valor estimado das parcelas quitadas</small><strong>{brl(soma(c=>c.valorPago))}</strong></span><span><small>Saldo contratual estimado</small><strong>{brl(soma(c=>c.valorContrato-c.valorPago))}</strong></span></div>
    <p>Valores calculados exclusivamente a partir de contratos fictícios e parcelas simuladas. Nenhuma transação financeira foi executada.</p>
   </section>
  </div>
  <section className="demo-op-card demo-op-list"><div className="demo-op-list-head"><div><small>{section==="agenda"?"JORNADA FICTÍCIA":"RELATÓRIO OPERACIONAL FICTÍCIO"}</small><h2>{section==="financeiro"?"Acompanhamento por contrato":section==="agenda"?"Etapas da jornada":"Clientes e contratos em acompanhamento"}</h2></div><a href="/admin/clientes?demo=1"><FileText size={14}/> Abrir cadastro fictício completo <ArrowUpRight size={13}/></a></div>
   <div className="demo-op-table-wrap"><table><thead><tr><th>Cliente</th><th>Município</th><th>Contrato</th><th>Parcelas</th><th>Situação</th></tr></thead><tbody>{invoice.slice(0,80).map(c=><tr key={c.id}><td>{c.nome}<small>{c.id}</small></td><td>{c.municipio}/{c.uf}</td><td>{brl(c.valorContrato)}</td><td>{c.parcelasPagas}/{c.parcelasTotal}</td><td>{statusName[c.situacao]}</td></tr>)}</tbody></table></div>
   <footer>{n(all.length)} registros fictícios no recorte {invoice.length>80?"· exibindo os primeiros 80":"· todos exibidos"} · Para consulta completa, abra o cadastro de demonstração.</footer>
  </section>
 </main>;
}
