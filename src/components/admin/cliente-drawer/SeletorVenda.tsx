import { useState } from "react";
import { BuscaSelecaoLocal } from "./BuscaSelecaoLocal";
import { unirOpcoesVenda } from "@/lib/opcoesVenda";
import styles from "./ClienteDrawer.module.css";

type Props = { id:string; value:string; options:string[]; onChange:(value:string)=>void; adicionar?:"banco"|"vendedora"; onAdicionada?:(nome:string)=>void };
export function SeletorVenda({id,value,options,onChange,adicionar,onAdicionada}:Props) {
 const [aberto,setAberto]=useState(false),[nome,setNome]=useState(""),[salvando,setSalvando]=useState(false),[erro,setErro]=useState("");
 async function salvar() {
  if(!nome.trim()||salvando)return;
  setSalvando(true);setErro("");
  try {
   const r=await fetch("/api/admin/clientes/opcoes-venda",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tipo:adicionar,nome})});
   const d=await r.json();if(!r.ok)throw new Error(d.erro??"Não foi possível adicionar.");
   onAdicionada?.(d.nome);onChange(d.nome);setAberto(false);setNome("");
  } catch(e) {setErro(e instanceof Error?e.message:"Não foi possível adicionar.");} finally {setSalvando(false);}
 }
 return <>
  <BuscaSelecaoLocal id={id} value={value} options={unirOpcoesVenda(options,[value])} placeholder="Selecione ou digite para buscar" inputClassName={styles.input} selectOnly={Boolean(adicionar)} onChange={onChange}/>
  {adicionar&&!aberto&&<button type="button" className={styles.linkBtn} onClick={()=>{setAberto(true);setNome("");setErro("");}}>+ Adicionar {adicionar}</button>}
  {aberto&&<div className="mt-2 flex min-w-0 flex-wrap gap-2">
   <input autoFocus aria-label={`Nome da nova opção: ${adicionar}`} className={styles.input} value={nome} maxLength={120} onChange={e=>setNome(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void salvar();}if(e.key==="Escape"){e.preventDefault();setAberto(false);}}}/>
   <button type="button" className={styles.done} disabled={salvando||!nome.trim()} onClick={()=>void salvar()}>{salvando?"Adicionando…":"Adicionar"}</button>
   <button type="button" className={styles.cancel} disabled={salvando} onClick={()=>setAberto(false)}>Cancelar</button>
  </div>}
  {erro&&<p role="alert" className="mt-1 text-xs text-red-700">{erro}</p>}
 </>;
}
