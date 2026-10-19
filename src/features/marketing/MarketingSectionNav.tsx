import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, BarChart3, ChartNoAxesCombined, Menu, RefreshCw, X } from "lucide-react";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { MarketingBrand } from "./MarketingBrand";
import "./marketing-section-nav.css";

const LINKS=[
 {href:"/admin/marketing",label:"Previsão anual",description:"Caixa e calendário",Icon:BarChart3},
 {href:"/admin/marketing/mapeamento-vendas",label:"Mapeamento e vendas",description:"Origem e jornada comercial",Icon:ChartNoAxesCombined}
];
function go(href:string){
 if(window.location.pathname===href)return;
 window.history.pushState({},"",href);
 window.dispatchEvent(new Event("app:navigate"));
 window.scrollTo({top:0,behavior:"auto"});
}
export function MarketingSectionNav({active,onRefresh,refreshing=false}:{active:"previsao"|"vendas";onRefresh:()=>void;refreshing?:boolean}){
 const [open,setOpen]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const id=useId();
 const selected=LINKS[active==="previsao"?0:1];
 useEffect(()=>{
  const element=dialog.current;
  if(!element)return;
  if(!open){if(element.open)element.close();return;}
  element.showModal();
  const unlock=lockBodyScroll();
  return()=>{if(element.open)element.close();unlock();};
 },[open]);
 function close(){setOpen(false);trigger.current?.focus();}
 return <>
 <header className="mk-menu-toolbar">
  <div className="mk-menu-toolbar-start"><button ref={trigger} type="button" className="mk-menu-trigger" aria-label="Abrir menu de Marketing" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(true)}><Menu size={19}/></button><div className="mk-menu-toolbar-title"><span>Marketing</span><strong>{selected.label}</strong></div></div>
  <button type="button" className="mk-menu-refresh" aria-label="Atualizar dados" title="Atualizar dados" disabled={refreshing} onClick={onRefresh}><RefreshCw size={16} className={refreshing?"mk-spin":""}/><span>{refreshing?"Atualizando":"Atualizar"}</span></button>
 </header>
 <dialog ref={dialog} id={id} className="mk-menu-dialog" aria-labelledby={id+"-title"} onCancel={()=>setOpen(false)} onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)close();}}>
 <div className="mk-menu-panel">
  <div className="mk-menu-brand-row"><MarketingBrand/><button type="button" className="mk-menu-close" aria-label="Fechar menu de Marketing" onClick={close} autoFocus><X size={19}/></button></div>
  <div className="mk-menu-intro"><h2 id={id+"-title"}>Planejamento executivo</h2><p>Escolha a área que deseja consultar.</p></div>
  <nav className="mk-section-nav" aria-label="Páginas da área de Marketing">
  {LINKS.map((link,i)=><a key={link.href} href={link.href}
   className={"mk-section-link"+((active==="previsao"?i===0:i===1)?" mk-section-link-active":"")}
   aria-current={(active==="previsao"?i===0:i===1)?"page":undefined}
   onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();close();go(link.href);}}>
   <span className="mk-section-link-icon"><link.Icon size={17}/></span>
   <span className="mk-section-link-text"><strong>{link.label}</strong><small>{link.description}</small></span>
   </a>)}
  </nav>
  <footer className="mk-menu-footer"><a href="/admin/visao-geral" onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();close();go("/admin/visao-geral");}}><ArrowLeft size={17}/><span>Voltar ao painel</span></a></footer>
 </div>
 </dialog>
 </>;
}
