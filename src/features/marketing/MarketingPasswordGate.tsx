import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { MARK_SRC } from "@/assets/brand";
import "./marketing-access.css";

type Status={configurada:boolean;liberado:boolean;expiraEmMinutos:number;erro?:string};
type Json={ok?:boolean;liberado?:boolean;erro?:string;codigo?:string};
async function data<T>(path:string,init?:RequestInit):Promise<{ok:boolean;status:number;value:T}>{
 const response=await fetch(path,{...init,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(init?.headers||{})}});
 const value=await response.json().catch(()=>({})) as T;
 return {ok:response.ok,status:response.status,value};
}
export function MarketingPasswordGate({children}:{children:ReactNode}){
 const reduce=useReducedMotion();
 const [state,setState]=useState<"checking"|"locked"|"unavailable"|"unlocked">("checking");
 const [password,setPassword]=useState("");
 const [visible,setVisible]=useState(false);
 const [error,setError]=useState("");
 const [waiting,setWaiting]=useState(false);
 useEffect(()=>{
  let active=true;
  data<Status>("/api/admin/marketing-acesso/status").then(r=>{
   if(!active)return;
   if(!r.ok){setState("unavailable");setError(r.value.erro||"Não foi possível consultar a proteção de Marketing.");return;}
   if(!r.value.configurada){setState("unavailable");setError("A senha desta área ainda não foi configurada no Dev Console.");return;}
   setState(r.value.liberado?"unlocked":"locked");
  }).catch(()=>{if(active){setState("unavailable");setError("Sem conexão para validar o acesso. Marketing permanece protegido.");}});
  return()=>{active=false};
 },[]);
 async function unlock(e:FormEvent){
  e.preventDefault();if(waiting||!password)return;
  setWaiting(true);setError("");
  try{
   const result=await data<Json>("/api/admin/marketing-acesso/unlock",{method:"POST",body:JSON.stringify({senha:password})});
   setPassword("");
   if(!result.ok||!result.value.liberado){setError(result.value.erro||"Não foi possível validar a senha.");return;}
   setState("unlocked");
  }catch{setError("Não foi possível validar agora. Tente novamente.")}
  finally{setWaiting(false)}
 }
 if(state==="unlocked")return <>{children}</>;
 return <main className="mk-access-stage">
  <div className="mk-access-ambient" aria-hidden="true"/>
  <div className="mk-access-shell">
   <section className="mk-access-world">
    <div className="mk-access-world-top">
     <div className="mk-access-brand"><img src={MARK_SRC} alt="" /><span>Sra. Luck</span></div>
     <div className="mk-access-top-meta"><span className="mk-access-live-dot"/> PRIVATE INTELLIGENCE <span> / </span> 2026</div>
    </div>
    <div className="mk-access-editorial">
     <div className="mk-access-overline"><span/> CENTRAL DE INTELIGÊNCIA ESTRATÉGICA</div>
     <h1>Inteligência que <em>transforma</em> possibilidades.</h1>
     <p>Uma visão exclusiva para conectar campanhas, territórios, clientes e resultados. As decisões começam com os dados certos.</p>
    </div>
    <div className="mk-access-constellation" aria-hidden="true">
     <svg viewBox="0 0 600 410" className="mk-access-network" role="presentation">
      <defs>
       <linearGradient id="mk-line" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#edc7bd" stopOpacity=".08"/><stop offset=".55" stopColor="#ffd7c9" stopOpacity=".58"/><stop offset="1" stopColor="#fed8cb" stopOpacity=".09"/></linearGradient>
       <radialGradient id="mk-glow"><stop stopColor="#e7a4b4" stopOpacity=".18"/><stop offset="1" stopColor="#e7a4b4" stopOpacity="0"/></radialGradient>
      </defs>
      <circle cx="304" cy="202" r="173" fill="none" stroke="#edbdb5" strokeOpacity=".18" strokeDasharray="2 8"/>
      <circle cx="304" cy="202" r="116" fill="none" stroke="#f0c7b6" strokeOpacity=".16"/>
      {[[96,108],[92,281],[234,26],[474,83],[520,272],[326,379],[222,334],[403,333],[427,178]].map(([x,y],i)=>
       <motion.path key={i} d={`M304 202 Q${(304+x)/2} ${(202+y)/2-(i%2?27:-25)} ${x} ${y}`} stroke="url(#mk-line)" strokeWidth="1.15" fill="none"
        initial={reduce?false:{pathLength:0,opacity:.15}} animate={{pathLength:1,opacity:1}} transition={{duration:1.15,delay:.13+i*.09,ease:"easeOut"}}/>)}
      {([{x:96,y:108,s:"META"},{x:92,y:281,s:"LEADS"},{x:234,y:26,s:"CRM"},{x:474,y:83,s:"MÍDIA"},
         {x:520,y:272,s:"REGIÕES"},{x:326,y:379,s:"ROI"},{x:222,y:334,s:"VENDAS"},{x:403,y:333,s:"BI"},{x:427,y:178,s:"UTM"}]).map((n,i)=>
       <motion.g key={n.s} initial={reduce?false:{opacity:0,scale:.65}} animate={{opacity:1,scale:1}} transition={{duration:.55,delay:.52+i*.09}}>
        <circle cx={n.x} cy={n.y} r="24" fill="#6a394d" stroke="#d9aeb2" strokeOpacity=".7"/>
        <text x={n.x} y={n.y+3.2} textAnchor="middle" fill="#f3d7d5" fontSize="8" fontWeight="700" letterSpacing=".06em">{n.s}</text>
       </motion.g>)}
      <circle cx="304" cy="202" r="73" fill="url(#mk-glow)"/>
      <circle cx="304" cy="202" r="51" fill="#663a4d" stroke="#f1cac0" strokeWidth="1.5"/>
      <text x="304" y="198" textAnchor="middle" fill="#fff7f4" fontSize="13" fontWeight="750" letterSpacing=".1em">MARKETING</text>
      <text x="304" y="214" textAnchor="middle" fill="#e8c8c2" fontSize="7" fontWeight="600" letterSpacing=".12em">SRA. LUCK</text>
     </svg>
    </div>
    <footer className="mk-access-world-bottom"><span>ESTRATÉGIA <i/> PERFORMANCE <i/> CRESCIMENTO</span><span>© SRA. LUCK</span></footer>
   </section>
   <section className="mk-access-entry">
    <header className="mk-access-entry-head">
     <span className="mk-access-entry-brand">SL <i>✦</i></span>
     <span className="mk-access-entry-badge"><span/> ACESSO RESTRITO</span>
    </header>
    <div className="mk-access-center">
     <AnimatePresence mode="wait">
      <motion.div key={state} initial={reduce?false:{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0,y:-10}} transition={{duration:.43,ease:[.22,1,.36,1]}} className="mk-access-form-card">
       <div className="mk-access-kicker"><span/> PORTAL DE MARKETING</div>
       <h2>Um espaço de <em>visão e estratégia.</em></h2>
       <p className="mk-access-sub">{state==="checking"?"Validando sua sessão de Marketing…":"Digite a senha da área de Marketing para acessar os relatórios e a inteligência territorial."}</p>
       <div className="mk-access-product"><div className="mk-access-product-icon"><Sparkles size={20}/></div><div><strong>Marketing · Sra. Luck</strong><small>Previsão Anual · Mapeamento de Vendas</small></div><ShieldCheck size={16}/></div>
       {state==="checking"?<div className="mk-access-checking"><span className="mk-access-spinner"/> Consultando acesso protegido…</div>
       :state==="unavailable"?<div className="mk-access-error" role="alert"><LockKeyhole size={17}/><span>{error}</span></div>
       :<form onSubmit={unlock} className="mk-access-form">
         <label htmlFor="mkAccessPassword">SENHA DE ACESSO AO MARKETING</label>
         <div className="mk-access-password-box">
          <KeyRound size={19}/><input id="mkAccessPassword" type={visible?"text":"password"} autoComplete="off" autoFocus value={password}
            onChange={e=>setPassword(e.target.value.slice(0,128))} placeholder="Digite sua senha de acesso" required aria-invalid={Boolean(error)} />
          <button type="button" onClick={()=>setVisible(!visible)} aria-label={visible?"Ocultar senha":"Mostrar senha"}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
         </div>
         {error&&<p role="alert" className="mk-access-error"><LockKeyhole size={15}/>{error}</p>}
         <div className="mk-access-private"><ShieldCheck size={14}/> Senha validada com segurança pelo servidor.</div>
         <button type="submit" className="mk-access-button" disabled={waiting||!password}>
           <span>{waiting?"Verificando senha…":"Entrar no Marketing"}</span><span className="mk-access-button-icon"><ArrowRight size={19}/></span>
         </button>
        </form>}
       <div className="mk-access-divider"><span/> ACESSO EXCLUSIVO <span/></div>
       <div className="mk-access-footnote"><ShieldCheck size={17}/><p>Esta proteção é adicional ao login administrativo. A senha é configurada no Dev Console e não fica salva no navegador.</p></div>
       <a className="mk-access-back" href="/admin/visao-geral"><ArrowLeft size={16}/> Voltar ao painel administrativo</a>
      </motion.div>
     </AnimatePresence>
    </div>
    <footer className="mk-access-entry-footer"><span>© 2026 Sra. Luck.</span><span>Acesso protegido · Marketing</span></footer>
   </section>
  </div>
 </main>;
}
