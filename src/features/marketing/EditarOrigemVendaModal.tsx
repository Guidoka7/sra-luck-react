import { useState } from "react";
import { toast } from "sonner";
import type { Cliente,NovaVenda } from "@/types/database";
import { OrigemVendaFields,origemInicial } from "./OrigemVendaFields";
export type AlvoOrigemVenda={tipo:"cliente";registro:Cliente}|{tipo:"venda";registro:NovaVenda};
export function EditarOrigemVendaModal({alvo,onClose,onSaved}:{alvo:AlvoOrigemVenda;onClose:()=>void;onSaved:()=>void}){
 const r=alvo.registro;
 const [value,setValue]=useState(()=>origemInicial(r.uf_origem,r.municipio_ibge,alvo.tipo==="cliente"?alvo.registro.modalidade_venda:alvo.registro.modalidade_venda_manual,alvo.tipo==="venda"?alvo.registro.tipo_venda:null));
 const [saving,setSaving]=useState(false);
 const nome=alvo.tipo==="cliente"?alvo.registro.nome_completo:alvo.registro.nome_completo;
 async function save(e:React.FormEvent){
  e.preventDefault();setSaving(true);
  try{
   const url=alvo.tipo==="cliente"?`/api/admin/clientes/${encodeURIComponent(r.id)}`:`/api/admin/novas-vendas/${encodeURIComponent(r.id)}`;
   const response=await fetch(url,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    ufOrigem:value.uf||null,municipioIbge:value.municipioId||null,modalidadeVenda:value.modalidade||null
   })});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.erro??"Não foi possível salvar os dados.");
   toast.success("Cidade, UF e modalidade salvas.");
   onSaved();onClose();
  }catch(error){toast.error(error instanceof Error?error.message:"Falha ao salvar.");}
  finally{setSaving(false);}
 }
 return <div role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)onClose();}}
 style={{position:"fixed",inset:0,zIndex:2000,display:"grid",placeItems:"center",padding:16,background:"#1c1a24ae",backdropFilter:"blur(4px)"}}>
  <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Editar origem da cliente" style={{width:"min(100%,530px)",borderRadius:17,background:"#fffaf9",padding:24,boxShadow:"0 20px 70px #0003"}}>
    <span style={{fontSize:10,color:"#ae7b8e",fontWeight:800,letterSpacing:".12em"}}>INTELIGÊNCIA TERRITORIAL</span>
    <h2 style={{margin:"8px 0 7px",fontSize:21,color:"#65394e"}}>Origem da cliente</h2>
    <p style={{fontSize:12,color:"#887986",marginBottom:18}}>{nome} · Os campos salvos alimentam os indicadores de vendas do Marketing.</p>
    <OrigemVendaFields value={value} onChange={setValue} disabled={saving} crmTipo={alvo.tipo==="venda"?alvo.registro.tipo_venda:null}/>
    <div style={{display:"flex",justifyContent:"flex-end",gap:9,marginTop:22}}>
     <button type="button" onClick={onClose} disabled={saving} style={{padding:"10px 16px",borderRadius:9,border:"1px solid #ddc5ce",background:"white",color:"#705266"}}>Cancelar</button>
     <button type="submit" disabled={saving} style={{padding:"10px 17px",borderRadius:9,border:0,background:"#824f63",color:"white",fontWeight:750}}>{saving?"Salvando…":"Salvar informações"}</button>
    </div>
  </form>
 </div>;
}
