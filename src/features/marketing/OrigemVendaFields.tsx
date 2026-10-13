import { useMemo } from "react";
import { municipiosDoEstado } from "./marketing-state-city-data";

export type ModalidadeComercial = "online" | "presencial" | "";
export const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"] as const;
export function modalidadeVendaCrm(raw:string|null|undefined):ModalidadeComercial {
 const value=String(raw??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
 if(["online","on-line","venda online","venda on-line","digital","venda digital"].includes(value))return "online";
 if(["presencial","venda presencial","na unidade","unidade fisica"].includes(value))return "presencial";
 return "";
}
export type OrigemVendaDados={uf:string;municipioId:string;modalidade:ModalidadeComercial};
export function OrigemVendaFields({value,onChange,crmTipo,disabled=false}:{value:OrigemVendaDados;onChange:(next:OrigemVendaDados)=>void;crmTipo?:string|null;disabled?:boolean}){
 const cidades=useMemo(()=>municipiosDoEstado(value.uf),[value.uf]);
 const fieldStyle={width:"100%",padding:"10px 11px",borderRadius:9,border:"1px solid #d9c2c8",background:"#fff",color:"#624052",fontSize:12};
 return <div style={{display:"grid",gridTemplateColumns:"minmax(100px,1fr) minmax(180px,2.1fr)",gap:11}}>
  <label style={{fontSize:11,fontWeight:700,color:"#825769"}}>Estado (UF)
   <select style={fieldStyle} disabled={disabled} value={value.uf} onChange={e=>onChange({...value,uf:e.target.value,municipioId:""})}>
    <option value="">Não informado</option>{UFS_BR.map(uf=><option key={uf} value={uf}>{uf}</option>)}
   </select></label>
  <label style={{fontSize:11,fontWeight:700,color:"#825769"}}>Cidade de origem
   <select style={fieldStyle} disabled={disabled||!value.uf} value={value.municipioId} onChange={e=>onChange({...value,municipioId:e.target.value})}>
    <option value="">Não informada</option>{cidades.map(x=><option key={x.municipioId} value={x.municipioId}>{x.nome}</option>)}
   </select></label>
  <label style={{gridColumn:"1/-1",fontSize:11,fontWeight:700,color:"#825769"}}>Tipo de agendamento
   <select style={fieldStyle} disabled={disabled} value={value.modalidade} onChange={e=>onChange({...value,modalidade:e.target.value as ModalidadeComercial})}>
    <option value="">Não informada</option><option value="online">Online</option><option value="presencial">Presencial</option>
   </select>
   {crmTipo&&<small style={{display:"block",marginTop:5,color:"#8c8792",fontSize:10}}>Tipo de agendamento no CRM: {crmTipo}. A edição aqui não modifica o RD Station.</small>}
  </label>
 </div>;
}
export function origemInicial(uf:string|null|undefined,codigo:string|null|undefined,modalidade:string|null|undefined,crmTipo?:string|null):OrigemVendaDados{
 return {uf:uf??"",municipioId:codigo??"",modalidade:modalidade==="online"||modalidade==="presencial"?modalidade:modalidadeVendaCrm(crmTipo)};
}
