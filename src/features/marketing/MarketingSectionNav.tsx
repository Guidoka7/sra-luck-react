import { BarChart3, ChartNoAxesCombined } from "lucide-react";
import "./marketing-section-nav.css";

const LINKS=[
 {href:"/admin/marketing",label:"Previsão anual",description:"Caixa e calendário",Icon:BarChart3},
 {href:"/admin/marketing/mapeamento-vendas",label:"Mapeamento e vendas",description:"Origem e jornada comercial",Icon:ChartNoAxesCombined}
];
function go(href:string){
 if(window.location.pathname===href)return;
 window.history.pushState({},"",href);
 window.dispatchEvent(new Event("app:navigate"));
 window.scrollTo({top:0,behavior:"instant"});
}
export function MarketingSectionNav({active}:{active:"previsao"|"vendas"}){
 return <nav className="mk-section-nav" aria-label="Páginas da área de Marketing">
  {LINKS.map((link,i)=><a key={link.href} href={link.href}
   className={"mk-section-link"+((active==="previsao"?i===0:i===1)?" mk-section-link-active":"")}
   aria-current={(active==="previsao"?i===0:i===1)?"page":undefined}
   onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();go(link.href);}}>
   <span className="mk-section-link-icon"><link.Icon size={17}/></span>
   <span className="mk-section-link-text"><strong>{link.label}</strong><small>{link.description}</small></span>
   </a>)}
 </nav>;
}
