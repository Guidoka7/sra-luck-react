import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { filtrarOpcoesLocalizacao } from "@/lib/filtrarOpcoesLocalizacao";
import styles from "./BuscaSelecaoLocal.module.css";

type Props = {
 id:string;
 value:string;
 options:readonly string[];
 placeholder:string;
 disabled?:boolean;
 selectOnly?:boolean;
 inputClassName:string;
 onChange:(next:string)=>void;
};

/** Combobox real, não datalist: o clique sempre abre opções já preenchidas.
 * A lista usa um portal porque os cards do drawer têm overflow:hidden.
 * Preserva o input e a paleta existentes e não consulta a rede.
 */
export function BuscaSelecaoLocal({id,value,options,placeholder,disabled=false,selectOnly=false,inputClassName,onChange}:Props){
 const input=useRef<HTMLInputElement>(null);
 const painel=useRef<HTMLDivElement>(null);
 const listId=useId();
 const [aberto,setAberto]=useState(false);
 const [busca,setBusca]=useState<string|null>(null);
 const [rascunho,setRascunho]=useState<string|null>(null);
 const [indice,setIndice]=useState(0);
 const [ancora,setAncora]=useState({top:0,left:0,width:200});
 const [escuro,setEscuro]=useState(false);
 const visiveis=useMemo(()=>filtrarOpcoesLocalizacao(options,busca??""),[options,busca]);
 const posicionar=useCallback(()=>{
  const rect=input.current?.getBoundingClientRect();
  if(!rect)return;
  const availableBelow=window.innerHeight-rect.bottom;
  const above=rect.top;
  const height=Math.min(244,Math.max(90,window.innerHeight-18));
  const top=availableBelow<height && above>availableBelow ? Math.max(6,rect.top-height-5) : rect.bottom+5;
  setAncora({top,left:rect.left,width:rect.width});
  setEscuro(Boolean(input.current?.closest(".dark")));
 },[]);
 const abrir=()=>{
  if(disabled)return;
  setBusca("");
  setRascunho(null);
  setIndice(0);
  posicionar();
  setAberto(true);
 };
 const escolher=(opcao:string)=>{
  onChange(opcao);
  setBusca(null);
  setRascunho(null);
  setIndice(0);
  setAberto(false);
 };
 useEffect(()=>{
  if(!aberto)return;
  const outside=(ev:Event)=>{
   const t=ev.target as Node;
   if(!input.current?.contains(t)&&!painel.current?.contains(t)){setAberto(false);setRascunho(null);}
  };
  const focusOut=(ev:FocusEvent)=>{
   const t=ev.target as Node;
   if(!input.current?.contains(t)&&!painel.current?.contains(t)){setAberto(false);setRascunho(null);}
  };
  document.addEventListener("pointerdown",outside);
  document.addEventListener("focusin",focusOut);
  window.addEventListener("scroll",posicionar,true);
  window.addEventListener("resize",posicionar);
  return ()=>{
   document.removeEventListener("pointerdown",outside);
   document.removeEventListener("focusin",focusOut);
   window.removeEventListener("scroll",posicionar,true);
   window.removeEventListener("resize",posicionar);
  };
 },[aberto,posicionar]);
 useEffect(()=>{
  if(aberto)painel.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({block:"nearest"});
 },[aberto,indice]);
 useEffect(()=>{if(disabled)setAberto(false);},[disabled]);
 return <>
  <div className={styles.fieldWrap}>
   <input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
     aria-expanded={aberto} aria-controls={aberto?listId:undefined}
     aria-activedescendant={aberto&&visiveis.length?listId+"-"+indice:undefined}
     className={inputClassName} disabled={disabled} autoComplete="off"
     maxLength={120} placeholder={placeholder} value={rascunho??value}
     onFocus={abrir} onClick={()=>{if(!aberto)abrir();}}
     onChange={e=>{setBusca(e.target.value);setIndice(0);setAberto(true);if(selectOnly)setRascunho(e.target.value);else onChange(e.target.value);}}
     onKeyDown={e=>{
      if(e.key==="Escape"){if(aberto){e.preventDefault();setAberto(false);setRascunho(null);}return;}
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){
       e.preventDefault();
       if(!aberto){abrir();return;}
       setIndice(i=>Math.max(0,Math.min(visiveis.length-1,i+(e.key==="ArrowDown"?1:-1))));
      }
      if(e.key==="Enter"&&aberto){
       e.preventDefault();
       if(visiveis[indice])escolher(visiveis[indice]);
      }
     }}
   />
   <span className={styles.chevron} aria-hidden="true">⌄</span>
  </div>
  {aberto && !disabled && typeof document!=="undefined" && createPortal(
   <div ref={painel} id={listId} role="listbox" aria-label={"Opções de "+id.replace("perfil-","")}
     className={escuro?styles.menuDark:styles.menu}
     style={{top:ancora.top,left:ancora.left,width:ancora.width}}>
     <div className={styles.summary}>{busca?visiveis.length+" resultados":options.length+" opções disponíveis"}</div>
     <div className={styles.options}>
      {visiveis.map((opcao,i)=><button type="button" role="option" id={listId+"-"+i}
       aria-selected={value===opcao} data-active={i===indice?"true":"false"}
       className={i===indice?styles.active:styles.option} key={opcao}
       onMouseDown={e=>e.preventDefault()} onClick={()=>escolher(opcao)}>
       {opcao}
      </button>)}
      {visiveis.length===0&&<span className={styles.empty}>Nenhuma opção. Confira a UF ou a digitação.</span>}
     </div>
   </div>,document.body)}
 </>;
}
