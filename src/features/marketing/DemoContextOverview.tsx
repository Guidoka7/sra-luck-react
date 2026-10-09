import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, BadgeCheck, BarChart3, CircleDollarSign, ClipboardList, FileWarning, MapPin, Search, ShieldAlert, Users, WalletCards, X } from "lucide-react";
import { DEMO_CLIENTS, DEMO_LABEL, type DemoClient } from "./marketing-demo-data";
import "./marketing-demo-context.css";

type Scope="geral"|"financeiro";
const status:Record<DemoClient["situacao"],string>={
 ativo:"Ativo",cancelado:"Cancelado",suspenso:"Suspenso",negativado:"Negativado",aguardando_financeiro:"Aguardando financeiro"
};
const money=(v:number)=>v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const num=(v:number)=>v.toLocaleString("pt-BR");
const YEARS=["todos",2026,2025,2024,2023,2022] as const;
function received(c:DemoClient){
 // Fictional paid instalments only. Do NOT treat as booked/settled Conta Azul amounts.
 return Math.round(c.valorContrato*c.parcelasPagas/c.parcelasTotal*100)/100;
}
function demoRow(c:DemoClient){return {c,paid:received(c),open:Math.round((c.valorContrato-received(c))*100)/100};}
export default function DemoContextOverview({scope}:{scope:Scope}){
 const reduce=useReducedMotion();
 const [year,setYear]=useState("todos"),[statusFilter,setStatusFilter]=useState("todos"),[search,setSearch]=useState(""),[selected,setSelected]=useState<DemoClient|null>(null);
 const all=useMemo(()=>DEMO_CLIENTS.map(demoRow),[]);
 const base=useMemo(()=>all.filter(({c})=>(year==="todos"||Number(c.fechadoEm.slice(0,4))===Number(year)) &&
 (statusFilter==="todos"||c.situacao===statusFilter) &&
 (!search||[c.nome,c.id,c.municipio,c.uf,c.origem].join(" ").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))),[all,year,statusFilter,search]);
 const kpis=useMemo(()=>({
  clients:base.length,online:base.filter(x=>x.c.modalidade==="online").length,estado:new Set(base.map(x=>x.c.uf)).size,
  contratado:base.reduce((s,x)=>s+x.c.valorContrato,0),
  recebido:base.reduce((s,x)=>s+x.paid,0),aberto:base.reduce((s,x)=>s+x.open,0),
  ativos:base.filter(x=>x.c.situacao==="ativo").length,
  cancelados:base.filter(x=>x.c.situacao==="cancelado").length,
  suspensos:base.filter(x=>x.c.situacao==="suspenso").length,
  negativados:base.filter(x=>x.c.situacao==="negativado").length,
  pendentes:base.filter(x=>x.c.situacao==="aguardando_financeiro").length,
 }),[base]);
 const openRatio=kpis.contratado?kpis.recebido/kpis.contratado:0;
 const yearTotals=YEARS.filter((x):x is 2026|2025|2024|2023|2022=>typeof x==="number").sort().map(y=>({y,q:all.filter(x=>Number(x.c.fechadoEm.slice(0,4))===y).length}));
 const max=Math.max(1,...yearTotals.map(x=>x.q));
 const activeStatus=Object.entries(status) as Array<[DemoClient["situacao"],string]>;
 return <div className="demo-overview">
  <div className="demo-overview-shell">
   <header className="demo-overview-head">
    <a href="/admin/marketing/mapeamento-vendas?demo=1"><ArrowLeft size={15}/> Mapa de calor</a>
    <span>SRA. LUCK · LABORATÓRIO DE DEMONSTRAÇÃO</span>
    <a href="/admin/visao-geral">Sair do DEMO <ArrowUpRight size={13}/></a>
   </header>
   <div className="demo-overview-warning"><ShieldAlert size={17}/><span>{DEMO_LABEL}. Esta visão é uma simulação isolada: <b>sem Supabase, CRM, baixa de parcelas, notificações ou cobrança</b>. Não utilize valores apresentados para decisões reais.</span></div>
   <section className="demo-overview-hero">
    <div><span className="demo-overview-eyebrow">PAINEL DE CONTEXTO GERAL · SIMULADO</span><h1>{scope==="financeiro"?"Financeiro":"Visão geral"} <em>DEMO.</em></h1><p>{scope==="financeiro"?"Jornada de recebimentos e status financeiros inteiramente fictícios, para validar filtros e indicadores.":"Base única de 162 clientes fictícias, com contratos e situações diferentes. O mesmo conjunto alimenta o mapa, os relatórios e o cadastro demonstrativo."}</p></div>
    <span className="demo-overview-badge">AMBIENTE SIMULADO <small>NENHUM DADO OPERACIONAL</small></span>
   </section>
   <nav className="demo-overview-navigation" aria-label="Navegação entre áreas demonstrativas">
    <a href="/admin/visao-geral?demo=1" className={scope==="geral"?"active":""}><BarChart3 size={16}/> Visão geral</a>
    <a href="/admin/clientes?demo=1"><Users size={16}/> Clientes</a>
    <a href="/admin/financeiro?demo=1" className={scope==="financeiro"?"active":""}><WalletCards size={16}/> Financeiro</a>
    <a href="/admin/marketing/mapeamento-vendas?demo=1"><MapPin size={16}/> Mapa de vendas</a>
   </nav>
   <div className="demo-overview-controls">
    <label>ANO DO CONTRATO <select value={year} onChange={e=>setYear(e.target.value)}><option value="todos">Todos os anos</option>{YEARS.slice(1).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label>STATUS <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="todos">Todos</option>{activeStatus.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label className="demo-overview-search"><Search size={15}/><input placeholder="Pesquisar cliente, contrato ou cidade" aria-label="Pesquisar registros demonstrativos" value={search} onChange={e=>setSearch(e.target.value)} /></label>
   </div>
   <section className="demo-overview-grid">
    {(scope==="financeiro"?[
     {icon:CircleDollarSign,label:"CONTRATADO FICTÍCIO",value:money(kpis.contratado),sub:"Soma dos contratos de teste"},
     {icon:BadgeCheck,label:"PARCELAS PAGAS (SIMULADO)",value:money(kpis.recebido),sub:"Proporção paga fictícia"},
     {icon:WalletCards,label:"SALDO EM ABERTO (SIMULADO)",value:money(kpis.aberto),sub:"Não são recebíveis reais"},
     {icon:ClipboardList,label:"CLIENTES NO RECORTE",value:num(kpis.clients),sub:"Dados exclusivamente de teste"}
    ]:[
     {icon:Users,label:"CLIENTES FICTÍCIAS",value:num(kpis.clients),sub:`${kpis.estado} estados no recorte`},
     {icon:BadgeCheck,label:"CONTRATOS ATIVOS",value:num(kpis.ativos),sub:`${kpis.pendentes} aguardam Financeiro`},
     {icon:CircleDollarSign,label:"VALOR CONTRATADO (DEMO)",value:money(kpis.contratado),sub:"Não é receita real"},
     {icon:MapPin,label:"VENDAS ONLINE",value:num(kpis.online),sub:`${kpis.clients-kpis.online} presenciais`}
    ]).map(k=><article className="demo-overview-stat" key={k.label}><span className="demo-overview-icon"><k.icon size={19}/></span><small>{k.label}</small><strong>{k.value}</strong><p>{k.sub}</p></article>)}
   </section>
   <div className="demo-overview-charts">
     <section><span className="demo-overview-eyebrow">DISTRIBUIÇÃO COMERCIAL</span><h2>Fechamentos por ano <small>SIMULADO</small></h2><div className="demo-overview-bars">{yearTotals.map(x=><button key={x.y} onClick={()=>setYear(String(x.y))} type="button" title={`${x.q} contratos fictícios fechados em ${x.y}`} className={year===String(x.y)?"active":""}><span>{x.q}</span><i style={{height:`${Math.max(6,x.q/max*100)}%`}}/><small>{x.y}</small></button>)}</div></section>
     <section><span className="demo-overview-eyebrow">CARTEIRA CONTRATUAL</span><h2>Panorama de situações</h2><div className="demo-overview-situations">{activeStatus.map(([key,label])=><button type="button" key={key} onClick={()=>setStatusFilter(statusFilter===key?"todos":key)} className={statusFilter===key?"selected":""}><span>{label}</span><strong>{base.filter(x=>x.c.situacao===key).length}</strong></button>)}</div>{scope==="financeiro"&&<div className="demo-overview-progress"><span><b>Proporção recebida em simulação</b><strong>{(100*openRatio).toFixed(1).replace(".",",")}%</strong></span><i><b style={{width:`${100*openRatio}%`}}/></i></div>}</section>
   </div>
   <section className="demo-overview-list">
    <div><span className="demo-overview-eyebrow">BASE ÚNICA • RASTREABILIDADE SINTÉTICA</span><h2>Contratos para simulação</h2><p>{base.length} registros fictícios — clique para visualizar a ficha, sem alterar dados.</p></div>
    <div className="demo-overview-table"><table><thead><tr><th>Cliente</th><th>Cidade / estado</th><th>Contrato</th><th>Situação</th><th>{scope==="financeiro"?"Pagamentos simulados":"Modalidade"}</th><th>Valor</th></tr></thead><tbody>
      {base.slice(0,120).map(({c,paid})=><tr key={c.id} onClick={()=>setSelected(c)}><td><b>{c.nome}</b><small>{c.id}</small></td><td>{c.municipio}/{c.uf}</td><td>{c.fechadoEm.split("-").reverse().join("/")}</td><td>{status[c.situacao]}</td><td>{scope==="financeiro"?`${c.parcelasPagas}/${c.parcelasTotal} parcelas`:c.modalidade}</td><td>{scope==="financeiro"?money(paid):money(c.valorContrato)}</td></tr>)}
    </tbody></table></div>
    {base.length>120&&<p className="demo-overview-list-note">Mostrando os primeiros 120 contratos. Acesse Clientes DEMO para consultar todos os 162 registros.</p>}
    <a className="demo-overview-all" href="/admin/clientes?demo=1">Ver cadastro fictício completo <ArrowUpRight size={14}/></a>
   </section>
   <div className="demo-overview-safe"><FileWarning size={15}/> Nenhuma linha aqui é um cadastro real. Todas as informações foram inventadas para demonstrar cenários operacionais sem escrever no banco.</div>
  </div>
  <AnimatePresence>{selected&&<motion.div className="demo-overview-mask" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}><motion.div role="dialog" aria-modal="true" aria-labelledby="demo-overview-profile" className="demo-overview-modal" initial={reduce?false:{opacity:0,scale:.97,y:15}} animate={{opacity:1,scale:1,y:0}} exit={{opacity:0}}><button onClick={()=>setSelected(null)} className="demo-overview-close" aria-label="Fechar ficha"><X size={17}/></button><span className="demo-overview-eyebrow">REGISTRO DE TESTE · SEM EFEITOS REAIS</span><h2 id="demo-overview-profile">{selected.nome}</h2><p>{selected.id} · {selected.municipio}/{selected.uf}</p><dl><dt>Data de fechamento</dt><dd>{selected.fechadoEm}</dd><dt>Modalidade</dt><dd>{selected.modalidade}</dd><dt>Status contratual</dt><dd>{status[selected.situacao]}</dd><dt>Valor fictício</dt><dd>{money(selected.valorContrato)}</dd><dt>Parcelas pagas simuladas</dt><dd>{selected.parcelasPagas} de {selected.parcelasTotal}</dd><dt>Total fictício recebido</dt><dd>{money(received(selected))}</dd><dt>Origem simulada</dt><dd>{selected.origem}</dd></dl><button onClick={()=>setSelected(null)} className="demo-overview-done">Fechar ficha</button></motion.div></motion.div>}</AnimatePresence>
 </div>;
}
