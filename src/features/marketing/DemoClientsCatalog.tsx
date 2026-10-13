import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, ChartNoAxesCombined, CheckCircle2, CircleDollarSign, Database, FileText, MapPin, Search, Users, X } from "lucide-react";
import { DEMO_CLIENTS, DEMO_LABEL, demoFilteredClients, type DemoClient } from "./marketing-demo-data";
import { carregarSimulacoesFinanceiras, moedaDemo, resumoFinanceiroDemo } from "./marketing-demo-finance";
import "./marketing-demo-clients.css";
const ALL_YEARS=[2026,2025,2024,2023,2022];
const states=Array.from(new Set(DEMO_CLIENTS.map(c=>c.uf))).sort();
const situation:Record<DemoClient["situacao"],string>={ativo:"Ativa",inadimplente:"Inadimplente",cancelado:"Cancelada",suspenso:"Suspensa",negativado:"Negativada",aguardando_financeiro:"Aguardando financeiro"};
const money=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const qty=(n:number)=>n.toLocaleString("pt-BR");
export default function DemoClientsCatalog(){
 const reduce=useReducedMotion();const [year,setYear]=useState("todos"),[uf,setUf]=useState("todos"),[mode,setMode]=useState("ambos"),[status,setStatus]=useState("todos"),[search,setSearch]=useState("");
 const [selected,setSelected]=useState<DemoClient|null>(()=>{const id=new URLSearchParams(window.location.search).get("cliente");return DEMO_CLIENTS.find(c=>c.id===id)??null;});
 const visible=useMemo(()=>demoFilteredClients({ano:year==="todos"?null:Number(year),uf:uf==="todos"?null:uf,canal:mode==="ambos"?"ambos":mode as "online"|"presencial",search}).filter(c=>status==="todos"||c.situacao===status)
 .sort((a,b)=>b.fechadoEm.localeCompare(a.fechadoEm)),[year,uf,mode,search,status]);
 const active=visible.filter(c=>c.situacao==="ativo").length;
 const cancelled=visible.filter(c=>c.situacao==="cancelado").length;
 const amount=visible.reduce((v,c)=>v+c.valorContrato,0);
 const countryCount=new Set(visible.map(c=>c.uf)).size;
 const finSelected = selected ? resumoFinanceiroDemo(selected, carregarSimulacoesFinanceiras()) : null;
 const destaques = finSelected ? (finSelected.parcelas.filter(p=>!p.pago).length ? finSelected.parcelas.filter(p=>!p.pago).slice(0,6) : finSelected.parcelas.slice(-6)) : [];
 return <main className="demo-catalog">
 <div className="demo-catalog-shell">
 <header className="demo-catalog-top"><a href="/admin/marketing/mapeamento-vendas?demo=1"><ArrowLeft size={15}/> Mapa de vendas</a><span className="demo-catalog-crest">S.</span><span className="demo-catalog-top-label">SRA. LUCK · AMBIENTE DE TESTES</span></header>
 <div className="demo-catalog-banner"><CheckCircle2 size={17}/><span>{DEMO_LABEL} · Registros fictícios espelhados do esquema privado sra_demo_500. Nenhuma ação modifica clientes, CRM, financeiro ou agenda reais.</span><a href="/admin/clientes">Voltar aos clientes reais <ArrowUpRight size={13}/></a></div>
 <section className="demo-catalog-title"><div><span className="demo-catalog-eyebrow">CADASTRO • VISÃO GERAL</span><h1>Clientes <em>&</em> contratos</h1><p>Explore as mesmas clientes fictícias utilizadas no mapa de calor e nos relatórios. Dados simulados para avaliar comportamento, filtros e jornadas.</p></div><span className="demo-catalog-total">{qty(DEMO_CLIENTS.length)}<small>CLIENTES FICTÍCIAS NA BASE</small></span></section>
 <div className="demo-catalog-metrics">
 <div><Users size={19}/><small>NO RECORTE</small><strong>{qty(visible.length)}</strong><span>Clientes e contratos</span></div>
 <div><CheckCircle2 size={19}/><small>CONTRATOS ATIVOS</small><strong>{qty(active)}</strong><span>{qty(cancelled)} cancelado(s)</span></div>
 <div><CircleDollarSign size={19}/><small>VALOR CONTRATADO (FICTÍCIO)</small><strong>{money(amount)}</strong><span>Não representa receita realizada</span></div>
 <div><MapPin size={19}/><small>COBERTURA</small><strong>{countryCount} UFs</strong><span>Entre as 27 cadastradas</span></div>
 </div>
 <section className="demo-catalog-workspace"><div className="demo-catalog-workspace-head"><div><span className="demo-catalog-eyebrow">BASE COMPARTILHADA</span><h2>Relação de clientes fictícias</h2></div><a href="/admin/marketing/mapeamento-vendas?demo=1"><ChartNoAxesCombined size={15}/> Visualizar no mapa <ArrowUpRight size={13}/></a></div>
 <div className="demo-catalog-filters">
  <label className="demo-catalog-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar cliente, cidade, contrato, status…" aria-label="Buscar clientes fictícias"/></label>
  <label>Ano <select value={year} onChange={e=>setYear(e.target.value)}><option value="todos">Todos</option>{ALL_YEARS.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
  <label>UF <select value={uf} onChange={e=>setUf(e.target.value)}><option value="todos">Brasil</option>{states.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
  <label>Contrato <select value={mode} onChange={e=>setMode(e.target.value)}><option value="ambos">Ambos</option><option value="online">Online</option><option value="presencial">Presencial</option></select></label>
  <label>Situação <select value={status} onChange={e=>setStatus(e.target.value)}><option value="todos">Todas</option>{Object.entries(situation).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 </div>
 <div className="demo-catalog-tablewrap"><table><thead><tr><th>Cliente</th><th>Cidade / estado</th><th>Fechamento</th><th>Modalidade</th><th>Situação</th><th>Contrato</th><th/></tr></thead><tbody>
 {visible.map(c=><tr key={c.id} onClick={()=>setSelected(c)}><td><span className="demo-catalog-name">{c.nome}</span><small>{c.id}</small></td><td>{c.municipio}<small>{c.uf} · IBGE {c.municipioId}</small></td><td>{c.fechadoEm.split("-").reverse().join("/")}</td><td><span className={`demo-catalog-mode ${c.modalidade}`}>{c.modalidade}</span></td><td><span className={`demo-catalog-status ${c.situacao}`}>{situation[c.situacao]}</span></td><td>{money(c.valorContrato)}</td><td><button type="button" onClick={e=>{e.stopPropagation();setSelected(c)}} aria-label={`Abrir resumo de ${c.nome}`}><ArrowUpRight size={15}/></button></td></tr>)}
 </tbody></table>{visible.length===0&&<div className="demo-catalog-empty">Nenhuma cliente fictícia corresponde aos filtros.</div>}</div>
 <footer className="demo-catalog-tablefoot"><span>{visible.length} clientes exibidas · dados exclusivamente sintéticos</span><a href="/admin/marketing/mapeamento-vendas?demo=1">Voltar ao mapa</a></footer>
 </section>
 </div>
 <AnimatePresence>{selected&&finSelected&&<motion.div className="demo-client-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}>
 <motion.div role="dialog" aria-modal="true" aria-labelledby="demo-client-detail-title" className="demo-client-dialog" initial={reduce?false:{opacity:0,y:18,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:8}}>
  <button type="button" className="demo-client-close" onClick={()=>setSelected(null)} aria-label="Fechar ficha"><X size={17}/></button>
  <span className="demo-catalog-eyebrow">CADASTRO E FINANCEIRO FICTÍCIOS · SOMENTE DEMONSTRAÇÃO</span>
  <h2 id="demo-client-detail-title">{selected.nome}</h2><p>{selected.id} · {selected.municipio}/{selected.uf}</p>
  <div className="demo-client-grid">
   <div><small>CONTRATO</small><strong>{money(selected.valorContrato)}</strong></div>
   <div><small>FECHAMENTO</small><strong>{selected.fechadoEm.split("-").reverse().join("/")}</strong></div>
   <div><small>MODALIDADE</small><strong>{selected.modalidade}</strong></div>
   <div><small>SITUAÇÃO</small><strong>{situation[selected.situacao]}</strong></div>
   <div><small>PARCELAS PAGAS SIMULADAS</small><strong>{finSelected.pagas} de {selected.parcelasTotal}</strong></div>
   <div><small>ORIGEM</small><strong>{selected.origem}</strong></div>
   <div><small>TOTAL QUITADO (DEMO)</small><strong>{moedaDemo(finSelected.pagoCentavos)}</strong></div>
   <div><small>SALDO FICTÍCIO</small><strong>{moedaDemo(finSelected.abertoCentavos)}</strong></div>
  </div>
  <section className="demo-client-installments" aria-label="Próximas parcelas simuladas">
   <h3>Parcelamento fictício</h3>
   <p>{finSelected.vencidas} parcela(s) simuladas vencidas · valores calculados em centavos exatos.</p>
   <div className="demo-client-installments-scroll"><table><thead><tr><th>Nº</th><th>Vencimento</th><th>Valor</th><th>Situação</th></tr></thead>
    <tbody>{destaques.map(p=><tr key={p.numero}><td>{p.numero}/{selected.parcelasTotal}</td><td>{p.vencimento.split("-").reverse().join("/")}</td><td>{moedaDemo(p.valorCentavos)}</td><td>{p.situacao==="paga"?"Paga (demo)":p.situacao==="vencida"?"Vencida (demo)":"A vencer"}</td></tr>)}</tbody>
   </table></div>
   <a className="demo-client-finance-link" href={`/admin/financeiro?demo=1&cliente=${encodeURIComponent(selected.id)}`}>Abrir financeiro completo desta cliente <ArrowUpRight size={15}/></a>
  </section>
  <div className="demo-client-dialog-info"><FileText size={16}/> Cliente, contrato, parcelas e pagamentos são exemplos isolados. Nenhum boleto, cobrança, baixa ou cliente é criado no sistema real.</div>
  <button type="button" className="demo-client-done" onClick={()=>setSelected(null)}>Fechar ficha</button>
 </motion.div></motion.div>}</AnimatePresence>
 </main>;
}
