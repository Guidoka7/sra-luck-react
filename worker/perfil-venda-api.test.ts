import { beforeEach, describe, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({allowed:true, session:true, writes:[] as {table:string;operation:string;value:any}[], reads:[] as string[]}));
vi.mock("./session",()=>({getCookie:()=>"session",verificarTokenAdmin:async()=>state.session?{adminId:"staff-test"}:null}));
vi.mock("./admin-auth",()=>({PERMISSOES_ADMIN:{CLIENTES_EDITAR:"clientes.editar"},buscarColaboradorAdminAtivo:async()=>({id:"staff-test"}),temPermissaoAdmin:()=>state.allowed}));
vi.mock("./supabase",()=>({createServiceSupabaseClient:()=>({from:(table:string)=>{
 state.reads.push(table);
 const q:any={select:()=>q,eq:()=>q,order:()=>q,range:()=>q,limit:()=>q,
  upsert:(value:any)=>{state.writes.push({table,operation:"upsert",value});return q;},
  update:(value:any)=>{state.writes.push({table,operation:"update",value});return q;},
  maybeSingle:async()=>({data:table==="integracao_catalogos"?{dados:{funis:[{filtros:[{fonte:"deal_field:owner_id",valores:[{rotulo:"Vendedora CRM"}]}]}]},atualizado_em:"2026-10-14T12:00:00Z"}:null,error:null}),
  single:async()=>({data:{id:"cliente-test",...state.writes.at(-1)?.value},error:null}),
  then:(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve)};return q;
}})}));
import { adminApi } from "./admin-api";
const env={CLIENTE_SESSION_SECRET:"test-only-secret"} as any;
const request=(path:string,method="GET",body?:unknown)=>new Request("https://test.local/api/admin/clientes"+path,{method,headers:{"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
beforeEach(()=>{state.allowed=true;state.session=true;state.writes=[];state.reads=[];});
describe("Perfil: catálogo e persistência autorizada",()=>{
 it("não consulta ou grava opções sem sessão",async()=>{
  state.session=false;expect((await adminApi(request("/opcoes-venda"),env))?.status).toBe(401);expect(state.reads).toEqual([]);
 });
 it("bloqueia adicionar opção sem permissão de editar clientes",async()=>{
  state.allowed=false;expect((await adminApi(request("/opcoes-venda","POST",{tipo:"banco",nome:"Banco novo"}),env))?.status).toBe(403);expect(state.writes).toEqual([]);
 });
 it("retorna nomes do catálogo CRM e os oito bancos iniciais",async()=>{
  const r=await adminApi(request("/opcoes-venda"),env);expect(r?.status).toBe(200);
  const d=await r!.json() as any;expect(d.vendedoras).toEqual(["Vendedora CRM"]);expect(d.bancos).toHaveLength(8);
 });
 it("nova opção tem chave estável para evitar duplicação em tentativas repetidas",async()=>{
  const r=await adminApi(request("/opcoes-venda","POST",{tipo:"vendedora",nome:"  Letícia  "}),env);expect(r?.status).toBe(200);
  const primeira=state.writes[0]?.value.chave;
  await adminApi(request("/opcoes-venda","POST",{tipo:"vendedora",nome:"LETICIA"}),env);
  expect(state.writes[1].value.chave).toBe(primeira);
  expect(state.writes.slice(0,1)).toEqual([{table:"integracao_catalogos",operation:"upsert",value:expect.objectContaining({provedor:"perfil_venda",chave:expect.stringMatching(/^vendedora_[a-f0-9]{40}$/),dados:{tipo:"vendedora",nome:"Letícia"}})}]);
 });
 it("rejeita opção vazia sem persistência",async()=>{
  expect((await adminApi(request("/opcoes-venda","POST",{tipo:"banco",nome:" "}),env))?.status).toBe(400);expect(state.writes).toEqual([]);
 });
 it("PATCH salva escolhas na cliente sem tocar carnês, CRM ou campos ausentes",async()=>{
  const r=await adminApi(request("/cliente-test","PATCH",{banco:"BRB Online",origemVenda:"Campanha manual",consultora:"Vendedora nova"}),env);
  expect(r?.status).toBe(200);expect(state.writes).toEqual([{table:"clientes",operation:"update",value:{banco:"BRB Online",origem_venda:"Campanha manual",consultora:"Vendedora nova"}}]);
 });
});
