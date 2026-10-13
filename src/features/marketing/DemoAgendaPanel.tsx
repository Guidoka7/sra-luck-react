import { useMemo, useState } from "react";
import { CalendarDays, Clock3, ShieldCheck } from "lucide-react";
import { DEMO_CLIENTS } from "./marketing-demo-data";
import "./marketing-demo-operations.css";

/** Somente leitura. Replica deterministicamente a agenda da massa SQL isolada.
 * Não usa as APIs administrativas de agendamento nem grava em public.*.
 */
type Scenario={id:string;clienteId:string;nome:string;uf:string;data:string;tipo:"termos"|"cirurgia"|"liberacao";status:string};
const reference="2026-01-01";
function dayOffset(days:number,date=reference){
 const d=new Date(date+"T12:00:00Z");
 d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10);
}
export function demoAgendaRows():Scenario[]{
 const items:Scenario[]=[];
 for(const c of DEMO_CLIENTS){
  const i=Number(c.id.replace(/^DEMO-/,""));
  if(!Number.isInteger(i)||i<1||i>500)continue;
  if(i%5!==0){
   const done=(c.situacao==="ativo"||c.situacao==="aguardando_financeiro")&&i%9===0;
   const status=c.situacao==="cancelado"||i%7===0?"Cancelado":done?"Realizado":"Confirmado";
   items.push({id:"t"+i,clienteId:c.id,nome:c.nome,uf:c.uf,data:dayOffset((i*7)%730),tipo:"termos",status});
  }
  if(i%3===0){
   items.push({id:"l"+i,clienteId:c.id,nome:c.nome,uf:c.uf,data:dayOffset(230,c.fechadoEm),tipo:"liberacao",
    status:["Pendente","Em análise","Aprovada","Recusada"][i%4]});
   if(i%5!==0)items.push({id:"c"+i,clienteId:c.id,nome:c.nome,uf:c.uf,data:dayOffset(230,c.fechadoEm),tipo:"cirurgia",
    status:c.situacao==="cancelado"?"Cancelada":i%9===0?"Realizada":"Agendada"});
  }
 }
 return items.sort((a,b)=>a.data.localeCompare(b.data)||a.nome.localeCompare(b.nome));
}
const labels={termos:"Termos",cirurgia:"Cirurgia",liberacao:"Liberação"} as const;
const fmt=(date:string)=>date.split("-").reverse().join("/");
export default function DemoAgendaPanel(){
 const [tipo,setTipo]=useState("todos");
 const [ano,setAno]=useState("todos");
 const [busca,setBusca]=useState("");
 const agenda=useMemo(()=>demoAgendaRows(),[]);
 const dates=useMemo(()=>[...new Set(agenda.map(x=>x.data.slice(0,4)))].sort(),[agenda]);
 const filtrados=useMemo(()=>agenda.filter(x=>(tipo==="todos"||x.tipo===tipo)&&(ano==="todos"||x.data.startsWith(ano))
  &&(!busca||[x.nome,x.clienteId,x.uf,x.status].join(" ").toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR")))),[agenda,tipo,ano,busca]);
 return <section className="demo-op-card" aria-label="Agenda operativa inteiramente simulada">
  <div className="demo-op-card-title"><CalendarDays size={19}/><div>
   <small>AGENDA DE TESTES · MESMA CARTEIRA SINTÉTICA</small><h2>Termos, cirurgias e liberações fictícias</h2>
  </div></div>
  <p className="demo-op-disclaimer"><ShieldCheck size={14}/> Datas e status são simulações de clientes DEMO.
   Não criam eventos no Google Agenda, não reservam vagas reais nem enviam mensagens.</p>
  <div className="demo-op-split">
   <span><small>Termos simulados</small><strong>{agenda.filter(x=>x.tipo==="termos").length}</strong></span>
   <span><small>Cirurgias simuladas</small><strong>{agenda.filter(x=>x.tipo==="cirurgia").length}</strong></span>
   <span><small>Liberações simuladas</small><strong>{agenda.filter(x=>x.tipo==="liberacao").length}</strong></span>
  </div>
  <div className="demo-op-filters" style={{marginTop:14}}>
   <label>Tipo <select aria-label="Filtrar tipo de agenda DEMO" value={tipo} onChange={e=>setTipo(e.target.value)}>
    <option value="todos">Todas as etapas</option><option value="termos">Termos</option>
    <option value="cirurgia">Cirurgias</option><option value="liberacao">Liberações</option>
   </select></label>
   <label>Ano <select aria-label="Filtrar ano da agenda DEMO" value={ano} onChange={e=>setAno(e.target.value)}>
    <option value="todos">Todos</option>{dates.map(d=><option value={d} key={d}>{d}</option>)}
   </select></label>
   <label><span>Pesquisar</span><input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Cliente, UF ou status" aria-label="Pesquisar agenda DEMO"/></label>
  </div>
  <div className="demo-op-table-wrap"><table><thead><tr>
   <th>Data fictícia</th><th>Etapa</th><th>Cliente</th><th>UF</th><th>Situação</th><th>Cadastro</th>
  </tr></thead><tbody>{filtrados.slice(0,150).map(x=><tr key={x.id}>
   <td>{fmt(x.data)}</td><td>{labels[x.tipo]}</td><td>{x.nome}<small>{x.clienteId}</small></td>
   <td>{x.uf}</td><td>{x.status}</td>
   <td><a className="demo-op-open" href={`/admin/clientes?demo=1&cliente=${encodeURIComponent(x.clienteId)}`}>
    Abrir cliente</a></td></tr>)}</tbody></table></div>
  <footer><Clock3 size={13}/> Exibindo {Math.min(150,filtrados.length)} de {filtrados.length} eventos fictícios no recorte.
   Refine por tipo, ano ou cliente. As informações não representam a agenda real.</footer>
 </section>;
}
