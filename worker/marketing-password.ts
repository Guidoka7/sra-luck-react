/** Proteção da aba Marketing: segunda senha compartilhada, sem segundo login.
 * A autorização do Admin continua obrigatória; a senha não concede permissões.
 */
import { createServiceSupabaseClient, type Env } from "./supabase";
import { getCookie, verificarTokenAdmin } from "./session";
import { DEV_CONSOLE_ADMIN_PREFIX } from "./dev-console-auth";

const COOKIE="marketing_access";
const TTL=45*60*1000;
const ITER=240000;
const LIMIT=5;
const INTERVAL=15*60*1000;
type Config={id:string;password_salt:string;password_hash:string;iterations:number;revision:number;updated_at:string};
const response=(data:unknown,status=200,headers:HeadersInit={})=>new Response(JSON.stringify(data),{
 status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}
});
const encode=(bytes:Uint8Array)=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const utf8=(s:string)=>new TextEncoder().encode(s);
async function mac(text:string,secret:string) {
 const key=await crypto.subtle.importKey("raw",utf8(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return encode(new Uint8Array(await crypto.subtle.sign("HMAC",key,utf8(text))));
}
async function derive(password:string,secret:string,salt:Uint8Array,it:number){
 const key=await crypto.subtle.importKey("raw",utf8(password+"|"+secret),"PBKDF2",false,["deriveBits"]);
 return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:salt as BufferSource,iterations:it},key,256));
}
function constantEqual(a:Uint8Array,b:Uint8Array){
 if(a.length!==b.length)return false;
 let diff=0;for(let n=0;n<a.length;n++)diff|=a[n]^b[n];return diff===0;
}
async function check(password:string,secret:string,c:Config){
 try{return constantEqual(await derive(password,secret,decode(c.password_salt),c.iterations),decode(c.password_hash))}
 catch{return false}
}
async function hashed(password:string,secret:string){
 const salt=crypto.getRandomValues(new Uint8Array(16));
 return {password_salt:encode(salt),password_hash:encode(await derive(password,secret,salt,ITER)),iterations:ITER};
}
const policy=(x:unknown):x is string=>typeof x==="string"&&x.length>=12&&x.length<=128&&/[A-Za-zÀ-ÿ]/.test(x)&&/[0-9]/.test(x)&&/[^\p{L}\p{N}\s]/u.test(x);
function cookie(request:Request,value:string,seconds=2700){
 const secure=new URL(request.url).protocol==="https:"?"; Secure":"";
 return COOKIE+"="+value+"; Path=/api/admin; Max-Age="+seconds+"; HttpOnly; SameSite=Lax"+secure;
}
async function signed(actor:string,version:number,secret:string,sessionCookie:string){
 const sid=await mac(sessionCookie,secret);
 const payload=encode(utf8(JSON.stringify({actor,revision:version,sid,iat:Date.now()})));
 return payload+"."+await mac(payload,secret);
}
async function validCookie(request:Request,actor:string,revision:number,secret:string){
 const token=getCookie(request,COOKIE);
 if(!token||token.length>1600)return false;
 const [raw,sig,...extra]=token.split(".");
 if(!raw||!sig||extra.length)return false;
 const calculated=await mac(raw,secret);
 if(!constantEqual(utf8(calculated),utf8(sig)))return false;
 try{const v=JSON.parse(new TextDecoder().decode(decode(raw))) as {actor:string;revision:number;sid:string;iat:number};
 const original=getCookie(request,'admin_session');
 if(!original||v.sid!==await mac(original,secret))return false;
 return v.actor===actor&&v.revision===revision&&Number.isFinite(v.iat)&&Date.now()>=v.iat-60000&&Date.now()-v.iat<TTL;}
 catch{return false}
}
async function adminActor(request:Request,env:Env){
 if(!env.CLIENTE_SESSION_SECRET)return null;
 const user=await verificarTokenAdmin(getCookie(request,"admin_session"),env.CLIENTE_SESSION_SECRET);
 return user?.adminId||null;
}
async function config(db:ReturnType<typeof createServiceSupabaseClient>){
 const {data,error}=await db.from("marketing_access_config").select("*").eq("id","marketing").maybeSingle();
 if(error)throw error;
 return data as Config|null;
}
export async function marketingPasswordApi(request:Request,env:Env):Promise<Response|null>{
 const path=new URL(request.url).pathname,method=request.method;
 if(!path.startsWith("/api/admin/marketing-acesso/"))return null;
 const action=path.slice("/api/admin/marketing-acesso/".length);
 const secret=env.CLIENTE_SESSION_SECRET;
 if(!secret || secret.length<32)return response({erro:"Configuração segura indisponível."},503);
 const actor=await adminActor(request,env);
 if(!actor)return response({erro:"Sessão administrativa necessária."},401);
 const technical=actor.startsWith(DEV_CONSOLE_ADMIN_PREFIX);
 if(action==="config" && !technical)return response({erro:"Configuração exclusiva do Dev Console."},403);
 if(!["status","unlock","config"].includes(action))return response({erro:"Rota não encontrada."},404);
 if((action==="config" && !["GET","PUT"].includes(method)) || (action==="status" && method!=="GET") ||
    (action==="unlock" && method!=="POST"))return response({erro:"Método não permitido."},405);
 const db=createServiceSupabaseClient(env);
 let current:Config|null;
 try{current=await config(db)}catch{return response({erro:"A configuração da proteção não pôde ser verificada; acesso bloqueado."},503)}
 if(action==="config" && method==="GET")return response({configurada:Boolean(current),atualizadaEm:current?.updated_at||null,revision:current?.revision||null});
 if(action==="status"){
   const unlocked=Boolean(current && await validCookie(request,actor,current.revision,secret));
   return response({configurada:Boolean(current),liberado:unlocked,expiraEmMinutos:45});
 }
 if(action==="config" && method==="PUT"){
   let payload:{senha?:unknown};
   try{payload=await request.json() as typeof payload}catch{return response({erro:"Corpo inválido."},400)}
   if(!policy(payload.senha))return response({erro:"Use de 12 a 128 caracteres, incluindo letras, números e pelo menos um símbolo."},400);
   try{
     const h=await hashed(payload.senha,secret);
     const {error}=await db.from("marketing_access_config").upsert({id:"marketing",...h,revision:(current?.revision||0)+1,updated_at:new Date().toISOString()},{onConflict:"id"});
     if(error)throw error;
     return response({ok:true,configurada:true,acessosAnterioresRevogados:true});
   }catch{return response({erro:"Não foi possível configurar a senha."},503)}
 }
 // Limite de tentativas por sessão: revogar não depende de cache local ao Worker.
 const key=await mac(actor,secret);
 const windowStart=new Date(Date.now()-INTERVAL).toISOString();
 const {count,error:limitError}=await db.from("marketing_access_failures")
  .select("id",{count:"exact",head:true}).eq("actor_key",key).gte("attempted_at",windowStart);
 if(limitError)return response({erro:"Não foi possível conferir o limite de tentativas."},503);
 if((count||0)>=LIMIT)return response({erro:"Limite de tentativas atingido. Tente novamente em 15 minutos."},429);
 let payload:{senha?:unknown};
 try{payload=await request.json() as typeof payload}catch{return response({erro:"Corpo inválido."},400)}
 if(!current)return response({erro:"Senha de Marketing ainda não configurada pelo Dev."},423);
 const supplied=typeof payload.senha==="string"?payload.senha:"";
 if(!supplied || supplied.length>256 || !await check(supplied,secret,current)){
   const {error}=await db.from("marketing_access_failures").insert({actor_key:key});
   if(error)return response({erro:"Não foi possível verificar o limite de tentativas."},503);
   return response({erro:"Senha de Marketing incorreta."},401);
 }
 // Uma liberação nunca substitui o login/admin RBAC.
 const activeSession=getCookie(request,'admin_session');
 if(!activeSession)return response({erro:'Sessão administrativa expirada.'},401);
 const grant=await signed(actor,current.revision,secret,activeSession);
 return response({ok:true,liberado:true},200,{"Set-Cookie":cookie(request,grant)});
}
export async function requireMarketingPassword(request:Request,env:Env):Promise<Response|null>{
 if(!new URL(request.url).pathname.startsWith("/api/admin/marketing/"))return null;
 if(!env.CLIENTE_SESSION_SECRET)return response({erro:"Proteção indisponível."},503);
 const actor=await adminActor(request,env);
 if(!actor||actor.startsWith(DEV_CONSOLE_ADMIN_PREFIX))return response({erro:"Acesso ao Marketing não autorizado."},403);
 try{
   const c=await config(createServiceSupabaseClient(env));
   if(c&&await validCookie(request,actor,c.revision,env.CLIENTE_SESSION_SECRET))return null;
   return response({erro:c?"Confirme a senha para acessar Marketing.":"Marketing bloqueado até a configuração da senha pelo Dev Console.",codigo:"MARKETING_SENHA_NECESSARIA"},423);
 }catch{return response({erro:"Não foi possível conferir o acesso ao Marketing."},503)}
}
