/**
 * Cadastro inicial autenticado por token temporário curto. Jamais transforma
 * formulário local em autorização; PIN validado exclusivamente no Worker.
 * Esta implementação exige a migration 141 em DEV antes de ativar as flags.
 */
import { createServiceSupabaseClient, type Env } from "./supabase";
import { getCookie, ONBOARDING_COOKIE_NAME, verificarTokenOnboarding, criarTokenSessao, setSessionCookie, clearOnboardingCookie } from "./session";
import { atualizarRegrasOperacionais } from "./regras-operacionais";

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const MAX_IBGE_TIMEOUT = 8000;

const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export const pinValido = (x:unknown):x is string=>typeof x==="string" && /^\d{6}$/.test(x);
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const unb64=(data:string)=>Uint8Array.from(atob(data.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-data.length%4)%4)),c=>c.charCodeAt(0));

async function derive(pin:string,secret:string,salt:Uint8Array,iterations:number) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin+":"+secret),"PBKDF2",false,["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:salt as BufferSource,iterations},key,256));
}
export async function hashPin(pin:string,secret:string){
 if(!pinValido(pin)||secret.length<32)throw Error("PIN inválido ou servidor não preparado");
 const salt=crypto.getRandomValues(new Uint8Array(16));
 return {salt:b64(salt),hash:b64(await derive(pin,secret,salt,210000)),iterations:210000};
}
export async function verifyPin(pin:string,secret:string,row:{salt:string;hash:string;iterations:number}):Promise<boolean>{
 if(!pinValido(pin) || !Number.isInteger(row.iterations) || row.iterations<210000)return false;
 try{
  const expected=unb64(row.hash),actual=await derive(pin,secret,unb64(row.salt),row.iterations);
  if(expected.length!==actual.length)return false;
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected[i]^actual[i];
  return diff===0;
 }catch{return false}
}
async function ibge(path:string){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),MAX_IBGE_TIMEOUT);
 try{
  const response=await fetch("https://servicodados.ibge.gov.br/api/v1/localidades/"+path,{signal:controller.signal,headers:{Accept:"application/json"},redirect:"error"});
  if(!response.ok)throw Error("IBGE indisponível");
  return await response.json() as any;
 }finally{clearTimeout(timeout)}
}
export async function confirmarMunicipio(uf:string,codigo:number):Promise<{uf:string;cidade:string;codigo:number}|null>{
 if(!UFS.has(uf)||!Number.isInteger(codigo)||codigo<1000000||codigo>9999999)return null;
 try{
  const m=await ibge("municipios/"+codigo);
  const code=String(m?.["microrregiao"]?.["mesorregiao"]?.UF?.sigla||m?.["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla||"");
  if(code!==uf || !m?.nome || m.id!==codigo)return null;
  return {uf,cidade:String(m.nome).slice(0,120),codigo};
 }catch{return null}
}
export async function clientOnboardingApi(request:Request,env:Env):Promise<Response|null>{
 const url=new URL(request.url),path=url.pathname;
 if(path==="/api/cliente/localidades" && request.method==="GET"){
  const uf=String(url.searchParams.get("uf")||"").toUpperCase();
  if(!UFS.has(uf))return json({erro:"UF inválida."},400);
  try{
   const dados=await ibge("estados/"+uf+"/municipios?orderBy=nome");
   if(!Array.isArray(dados))return json({erro:"Municípios indisponíveis."},503);
   return json({uf,cidades:dados.map((m:any)=>({codigo:Number(m.id),nome:String(m.nome)})).filter((x:any)=>x.codigo>0&&x.nome)});
  }catch{return json({erro:"Não foi possível carregar os municípios."},503)}
 }
 if(path!=="/api/cliente/onboarding")return null;
 if(request.method!=="POST")return json({erro:"Método não permitido."},405);
 if(!env.CLIENTE_SESSION_SECRET)return json({erro:"Serviço indisponível."},503);
 const token=await verificarTokenOnboarding(getCookie(request,ONBOARDING_COOKIE_NAME),env.CLIENTE_SESSION_SECRET);
 if(!token)return json({erro:"Sessão de cadastro expirada. Entre novamente."},401);
 const regras=await atualizarRegrasOperacionais(env,true);
 let body:{pin?:unknown;confirmarPin?:unknown;uf?:unknown;municipioIbge?:unknown};
 try{body=await request.json()}catch{return json({erro:"Dados inválidos."},400)}
 const db=createServiceSupabaseClient(env);
 const {data:registered,error:credError}=await db.from("cliente_pin_credenciais").select("cliente_id").eq("cliente_id",token.clienteId).maybeSingle();
 if(regras.appPinHabilitado && credError)return json({erro:"Cadastro PIN temporariamente indisponível."},503);
 const shouldEnrollPin=regras.appPinHabilitado&&!registered;
 if(regras.appPinHabilitado&&registered&&!token.pinVerificado)return json({erro:"Validação anterior do PIN necessária."},403);
 if(shouldEnrollPin && (!pinValido(body.pin)||body.pin!==body.confirmarPin))return json({erro:"Informe e confirme um PIN de seis dígitos."},400);
 let location:null|{uf:string;cidade:string;codigo:number}=null;
 const hasLocation=body.uf!==undefined||body.municipioIbge!==undefined;
 if(regras.appLocalizacaoHabilitada && hasLocation){
  location=await confirmarMunicipio(String(body.uf||"").toUpperCase(),Number(body.municipioIbge));
  if(!location)return json({erro:"Selecione uma UF e cidade oficiais."},400);
 }
 const {data:client,error:clientError}=await db.from("clientes").select("id,uf_origem,municipio_ibge").eq("id",token.clienteId).maybeSingle();
 if(clientError||!client)return json({erro:"Cadastro não encontrado."},404);
 if(regras.appLocalizacaoObrigatoria&&!location&&!client.municipio_ibge)return json({erro:"Informe sua UF e cidade para continuar."},400);
 if(location){
  const {error}=await db.from("clientes").update({uf_origem:location.uf,cidade_origem:location.cidade,municipio_ibge:location.codigo}).eq("id",token.clienteId);
  if(error)return json({erro:"Não foi possível salvar sua cidade."},500);
 }
 if(shouldEnrollPin){
  const v=await hashPin(body.pin as string,env.CLIENTE_SESSION_SECRET);
  const {error}=await db.from("cliente_pin_credenciais").insert({cliente_id:token.clienteId,...v});
  if(error)return json({erro:"Não foi possível concluir a configuração do PIN."},500);
 }
 const auth=await criarTokenSessao(token.clienteId,env.CLIENTE_SESSION_SECRET,regras.appPinHabilitado);
 const secure=url.protocol==="https:";
 const response=json({ok:true,cadastroConcluido:true});
 response.headers.append("Set-Cookie",setSessionCookie(auth,secure));
 response.headers.append("Set-Cookie",clearOnboardingCookie(secure));
 return response;
}
