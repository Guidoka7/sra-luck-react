import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, BarChart3, ChartNoAxesCombined, ChevronRight, GitBranch, Info, MapPinned, ShieldCheck, Target, Users } from "lucide-react";
import { MarketingSectionNav } from "./MarketingSectionNav";
import "./marketing-experience.css";
import "./marketing-mapping-sales.css";

const cards=[
 {title:"Mapeamento de origem",eyebrow:"AQUISIÇÃO",Icon:MapPinned,
  description:"Identificação dos canais que geram os leads, com priorização dos campos Fonte e Campanha.",
  fields:["Fonte","Campanha","Origem registrada"]},
 {title:"Jornada comercial",eyebrow:"FUNIL",Icon:GitBranch,
  description:"Acompanhamento das etapas de atendimento, agendamento e evolução até a venda.",
  fields:["SDR responsável","Reuniões","Etapa do funil"]},
 {title:"Vendas e conversão",eyebrow:"RESULTADOS",Icon:Target,
  description:"Leitura das vendas por período, canal e responsável, após validar a definição e origem dos dados.",
  fields:["Vendedora","Venda","Conversão"]},
];
const journey=["Novo lead","Tentando contato","Reunião agendada","Reunião realizada","Venda"];
export default function MarketingMappingSales(){
 const reduce=useReducedMotion();
 return <main className="mk mk-v2 mk-mapping"><div className="mk-shell">
  <header className="mk-compact-nav"><div className="mk-brand"><span className="mk-brand-crest">S.</span><span><b>SRA. LUCK</b><small>MARKETING · INTELIGÊNCIA</small></span></div><span className="mk-compact-nav-middle">Planejamento executivo</span><div className="mk-compact-nav-actions"><a href="/admin/visao-geral"><ArrowLeft size={15}/> Painel</a></div></header>
  <MarketingSectionNav active="vendas"/>
  <motion.section className="mk-mapping-hero" initial={reduce?false:{opacity:0,y:15}} animate={{opacity:1,y:0}} transition={{duration:.42,ease:[.2,.7,.2,1]}}>
   <div className="mk-mapping-headline"><span className="mk-kicker"><ChartNoAxesCombined size={13}/> INTELIGÊNCIA COMERCIAL</span>
    <h1>Mapeamento <span>&</span> vendas</h1>
    <p>Uma visão dedicada à origem dos leads, à jornada comercial e aos resultados de vendas da Sra. Luck.</p>
   </div>
   <div className="mk-mapping-illustration" aria-hidden="true"><span><Users size={21}/></span><i/><span><GitBranch size={22}/></span><i/><span><BarChart3 size={23}/></span></div>
  </motion.section>
  <div className="mk-mapping-readiness"><Info size={17}/><span><strong>Estrutura em preparação.</strong> Esta página já está separada da Previsão Anual. Ainda não foram autorizados nem conectados os indicadores de vendas; por isso não exibimos valores fictícios ou totais do CRM.</span></div>
  <section className="mk-mapping-content" aria-label="Estrutura planejada de mapeamento e vendas">
   <div className="mk-mapping-section-title"><div><span className="mk-kicker">VISÃO COMERCIAL</span><h2>De onde chegam os leads até a venda</h2></div><span>3 pilares do acompanhamento</span></div>
   <div className="mk-mapping-cards">{cards.map((card,i)=><motion.article className="mk-mapping-card" key={card.title} initial={reduce?false:{opacity:0,y:13}} animate={{opacity:1,y:0}} transition={{delay:reduce?0:.08*i,duration:.4}}>
    <span className="mk-mapping-card-icon"><card.Icon size={19}/></span>
    <small>{card.eyebrow}</small><h3>{card.title}</h3><p>{card.description}</p>
    <div className="mk-mapping-fields">{card.fields.map(field=><span key={field}>{field}</span>)}</div>
   </motion.article>)}</div>
  </section>
  <section className="mk-mapping-flow" aria-label="Etapas de referência para o mapeamento">
   <div className="mk-mapping-section-title"><div><span className="mk-kicker">ETAPAS DE REFERÊNCIA</span><h2>Jornada a ser analisada</h2></div><span>Fluxo ilustrativo — sem contagens</span></div>
   <div className="mk-mapping-pipeline">{journey.map((name,i)=><div className="mk-mapping-step" key={name}><span className="mk-mapping-step-number">{String(i+1).padStart(2,"0")}</span><b>{name}</b>{i<journey.length-1&&<ChevronRight size={15} className="mk-mapping-step-chevron"/>}</div>)}</div>
   <p className="mk-mapping-footnote"><ShieldCheck size={14}/> Atribuição de Fonte/Campanha, definição da venda e responsáveis devem ser validados antes de calcular volumes ou taxas de conversão.</p>
  </section>
  <div className="mk-mapping-end"><div><span className="mk-kicker">PRÓXIMA ETAPA</span><strong>Definir os indicadores e o mapeamento oficial do CRM.</strong><p>Depois conectaremos a fonte adequada, com tratamento de duplicidades e registro explícito de informações ausentes.</p></div><ArrowUpRight size={21}/></div>
 </div></main>;
}
