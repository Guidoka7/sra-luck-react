import { useEffect, useRef, type ReactNode } from 'react';
import extra from './PbixWorkspace.module.css';
export function BiDialog({children,label,onClose,large=false}:{children:ReactNode;label:string;onClose:()=>void;large?:boolean}) {
 const ref=useRef<HTMLElement>(null);const closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const element=ref.current;const focusable=()=>Array.from(element?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')??[]);
  (focusable()[0]??element)?.focus();
  const keys=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeRef.current();}if(event.key==='Tab'){const items=focusable();if(!items.length){event.preventDefault();return;}const first=items[0],last=items[items.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}};
  element?.addEventListener('keydown',keys);return ()=>{element?.removeEventListener('keydown',keys);previous?.focus();};
 },[]);
 return <div className={extra.modalBackdrop}><section ref={ref} className={`${extra.modal} ${large?extra.largeModal:''}`} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}>{children}</section></div>;
}
