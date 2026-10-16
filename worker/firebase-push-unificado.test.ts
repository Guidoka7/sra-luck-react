import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({read:vi.fn(),db:vi.fn()}));
vi.mock("./integrations-credenciais",()=>({obterCredencial:mocks.read,obterCredencialParaValidacao:mocks.read,integracaoDesativada:async()=>false}));
vi.mock("./supabase",()=>({createServiceSupabaseClient:mocks.db}));
import { enviarFCMParaCliente, validarContaFCM, contaServico, carregarContaFCM, fingerprintFCM } from "./android-fcm-sender";
import { statusFirebasePush } from "./push-settings";
import type {Env} from "./supabase";
const env={} as Env;
async function account(){
 const key=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const der=new Uint8Array(await crypto.subtle.exportKey("pkcs8",key.privateKey));
 return {type:"service_account" as const,project_id:"sra-luck-test",client_email:"sender@sra-luck-test.iam.gserviceaccount.com",private_key:"-----BEGIN PRIVATE KEY-----\n"+btoa(String.fromCharCode(...der))+"\n-----END PRIVATE KEY-----"};
}
function chain(result:unknown){const c:any={then:(resolve:any)=>Promise.resolve(result).then(resolve)};for(const key of ['select','eq','order','limit','delete'])c[key]=()=>c;c.maybeSingle=async()=>result;return c;}
beforeEach(()=>{vi.restoreAllMocks();vi.resetAllMocks();});
describe('Firebase integrado ao Push existente',()=>{
 it('lê a conta do mesmo cofre web_push, sem exigir env duplicado',async()=>{
  const a=await account();mocks.read.mockResolvedValue(JSON.stringify(a));
  expect(await carregarContaFCM(env)).toEqual(a);expect(mocks.read).toHaveBeenCalledWith(env,'web_push','fcm_service_account_json');
 });
 it('encaminha texto completo, identidade e ações do mesmo aviso para FCM',async()=>{
  const a=await account();mocks.read.mockResolvedValue(JSON.stringify(a));
  const sent:any[]=[];vi.stubGlobal('fetch',vi.fn(async(url:any,init:any)=>{
   if(String(url).includes('oauth2'))return new Response(JSON.stringify({access_token:'test-oauth-token',expires_in:3600}),{status:200});
   sent.push(JSON.parse(init.body));return new Response('{}',{status:200});
  }));
  const db:any={from:()=>chain({data:[{id:'device',token:'test-device-token'}],error:null})};
  const body='Mesmo template completo. '.repeat(24);
  const result=await enviarFCMParaCliente(env,db,'client',{title:'Título único',body,notificationId:'notification-1',installmentId:'installment-1',action:'open',tag:'same-tag',destino:'parcelas',url:'/agenda?destino=parcelas'});
  expect(result.enviadas).toBe(1);expect(sent).toHaveLength(1);
  expect(sent[0].message.notification).toEqual({title:'Título único',body});
  expect(sent[0].message.data).toMatchObject({notificationId:'notification-1',installmentId:'installment-1',action:'open',tag:'same-tag',destino:'parcelas',url:'/agenda?destino=parcelas'});
  expect(sent[0].message.android.notification.tag).toBe('same-tag');vi.unstubAllGlobals();
 });
 it('APK compatível recebe data-only com CTAs de pagamento sem duplicar notificação',async()=>{
  const a=await account();mocks.read.mockResolvedValue(JSON.stringify(a));
  const sent:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(url:any,init:any)=>{
    if(String(url).includes('oauth2')) return new Response(JSON.stringify({access_token:'test-oauth-token',expires_in:3600}),{status:200});
    sent.push(JSON.parse(init.body));return new Response('{}',{status:200});
  }));
  const db:any={from:()=>chain({data:[{id:'device',token:'test-device-token',device_key:'01234567-89ab-4def-8abc-0123456789ab-a2'}],error:null})};
  const boletoId='01234567-89ab-4def-8abc-0123456789ab';
  const r=await enviarFCMParaCliente(env,db,'client',{
    title:'Sua parcela venceu',body:'Texto financeiro',tipo:'parcela_atrasada',destino:'pagamentos',installmentId:boletoId,
  });
  expect(r.enviadas).toBe(1);
  expect(sent).toHaveLength(1);
  expect(sent[0].message.notification).toBeUndefined();
  expect(sent[0].message.android.notification).toBeUndefined();
  expect(sent[0].message.data).toMatchObject({title:'Sua parcela venceu',body:'Texto financeiro',tipo:'parcela_atrasada',installmentId:boletoId});
  expect(JSON.parse(sent[0].message.data.buttons)).toEqual([
    {id:'pay',label:'Pagar agora'}, {id:'installments',label:'Ver parcelas'},
  ]);
  vi.unstubAllGlobals();
 });
 it('rotação da chave da mesma conta invalida o cache OAuth',async()=>{
  const a=await account(),b=await account();
  const fetchMock=vi.fn(async()=>new Response(JSON.stringify({access_token:'test',expires_in:3600}),{status:200}));vi.stubGlobal('fetch',fetchMock);
  await validarContaFCM(a);await validarContaFCM(a);await validarContaFCM(b);
  expect(fetchMock).toHaveBeenCalledTimes(2);vi.unstubAllGlobals();
 });
 it('status do Admin mostra contagens e projeto sem retornar segredo nem token',async()=>{
  const a=await account();mocks.read.mockResolvedValue(JSON.stringify(a));
  mocks.db.mockReturnValue({from:(table:string)=>table==='android_push_tokens'?chain({count:3,error:null}):chain({data:{created_at:'2026-10-16T18:00:00Z',detalhes:{validado:true,fingerprint:''}},error:null})});
  const state=await statusFirebasePush(env);expect(state).toMatchObject({configurado:true,projeto:'sra-luck-test',dispositivos:3,validado:false,entregaComprovada:false});
  expect(JSON.stringify(state)).not.toContain(a.private_key);expect(JSON.stringify(state)).not.toContain(a.client_email);
 });
 it('falha ao ler dispositivos fica desconhecida, sem transformar erro em zero',async()=>{
  mocks.read.mockResolvedValue(null);mocks.db.mockReturnValue({from:()=>chain({count:null,error:{code:'unavailable'},data:null})});
  expect(await statusFirebasePush(env)).toMatchObject({dispositivos:null,dispositivosDisponiveis:false,validado:false});
 });
 it('rejeita conta inválida antes de autenticar ou consultar aparelhos',async()=>{
  mocks.read.mockResolvedValue('{}');const from=vi.fn();const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  const r=await enviarFCMParaCliente(env,{from} as never,'client',{title:'Aviso',body:'Texto'});
  expect(r.configurado).toBe(false);expect(from).not.toHaveBeenCalled();expect(fetch).not.toHaveBeenCalled();expect(contaServico({FCM_SERVICE_ACCOUNT_JSON:'{}'} as Env)).toBeNull();vi.unstubAllGlobals();
 });
});
