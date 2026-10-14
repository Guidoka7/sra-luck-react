import { beforeEach, describe, expect, it, vi } from "vitest";
const s=vi.hoisted(()=>({session:true,allowed:true,existing:true,rpcs:[] as {name:string;args:any}[],writes:0,fail:false}));
vi.mock("./session",()=>({ADMIN_COOKIE_NAME:"admin_session",getCookie:()=>"test",verificarTokenAdmin:async()=>s.session?{adminId:"qa"}:null}));
vi.mock("./admin-auth",()=>({PERMISSOES_ADMIN:{FINANCEIRO_BAIXA_MANUAL:"financeiro"},buscarColaboradorAdminAtivo:async()=>({id:"qa"}),temPermissaoAdmin:()=>s.allowed}));
vi.mock("./supabase",()=>({createServiceSupabaseClient:()=>({
 from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,limit:()=>q,order:()=>q,maybeSingle:async()=>({data:table==="clientes"?{id:"cliente",valor_contrato:20000}:null,error:null}),update:()=>{s.writes++;return q;},then:(resolve:any)=>Promise.resolve({data:table==="boletos"&&s.existing?[{id:"antiga",numero_parcela:1,total_parcelas:64,status:"pago"}]:[],error:null}).then(resolve)};return q;},
 rpc:async(name:string,args:any)=>{s.rpcs.push({name,args});return s.fail?{data:null,error:{message:"O financeiro mudou desde a prévia"}}:{data:name==="previa_reparcelamento_manual"?{assinatura:"snapshot",totalPlano:36554.40}:{quantidade:60,totalPlano:36554.40,boletos:[{numero_parcela:1,total_parcelas:60}]},error:null};},
 channel:()=>({send:async()=>{}})
})}));
import { adminParcelas } from "./admin-parcelas";
const payload={planoManual:true,valorParcela:609.24,quantidadeParcelas:64,renegociarParaParcelas:60,valorContrato:20000,taxaPercentual:77,primeiroVencimento:"2026-11-30"};
const env={CLIENTE_SESSION_SECRET:"qa-only"} as any;
const req=(body:any)=>new Request("https://test.local/api/admin/clientes/cliente/boletos",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{s.session=true;s.allowed=true;s.existing=true;s.rpcs=[];s.writes=0;s.fail=false;});
describe("renegociação real pela API",()=>{
 it("recusa o cálculo legado com abatimento antes de chamar qualquer RPC",async()=>{
  const r=await adminParcelas(req({...payload,planoManual:false,previa:true}),env);
  expect(r?.status).toBe(409);expect(s.rpcs).toEqual([]);
 });
 it("cria um novo plano personalizado com prévia e confirmação por POST",async()=>{
  s.existing=false;
  const body={...payload,renegociarParaParcelas:undefined,quantidadeParcelas:17,faixasParcelas:[{quantidade:17,valor:700}],previa:true};
  const request=new Request("https://test.local/api/admin/clientes/cliente/boletos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  expect((await adminParcelas(request,env))?.status).toBe(200);
  expect(s.rpcs[0]).toMatchObject({name:"previa_reparcelamento_manual",args:{p_quantidade:17}});
 });
 it("confere e confirma faixas Flex pela RPC transacional",async()=>{
  const faixasParcelas=[{quantidade:6,valor:300},{quantidade:30,valor:null}];
  expect((await adminParcelas(req({...payload,renegociarParaParcelas:36,faixasParcelas,previa:true}),env))?.status).toBe(200);
  expect(s.rpcs[0]).toMatchObject({name:"previa_reparcelamento_manual",args:{p_quantidade:36,p_faixas:faixasParcelas}});
  expect((await adminParcelas(req({...payload,renegociarParaParcelas:36,faixasParcelas,assinatura:"snapshot",idempotencia:"flex"}),env))?.status).toBe(200);
  expect(s.rpcs[1]).toMatchObject({name:"salvar_reparcelamento_manual",args:{p_quantidade:36,p_idempotencia:"flex",p_faixas:faixasParcelas}});
 });
 it("aceita quantidade personalizada e recusa zero, fração ou excesso sem gravar",async()=>{
  expect((await adminParcelas(req({...payload,renegociarParaParcelas:17,previa:true}),env))?.status).toBe(200);
  expect(s.rpcs[0].args.p_quantidade).toBe(17);
  for (const quantidade of [0,17.5,241]) expect((await adminParcelas(req({...payload,renegociarParaParcelas:quantidade,previa:true}),env))?.status).toBe(400);
  expect(s.rpcs).toHaveLength(1);
 });
 it("confere o total informado sem abatimento e sem gravar",async()=>{
  const r=await adminParcelas(req({...payload,previa:true}),env);expect(r?.status).toBe(200);expect(await r!.json()).toMatchObject({previa:{totalPlano:36554.40}});expect(s.writes).toBe(0);expect(s.rpcs[0]).toMatchObject({name:"previa_reparcelamento_manual",args:{p_quantidade:60,p_faixas:[{quantidade:60,valor:609.24}]}});
 });
 it("confirma 60 com assinatura e idempotência, sem chamar o reajuste legado",async()=>{
  const r=await adminParcelas(req({...payload,assinatura:"snapshot",idempotencia:"operation"}),env);expect(r?.status).toBe(200);expect(s.rpcs).toHaveLength(1);expect(s.rpcs[0]).toMatchObject({name:"salvar_reparcelamento_manual",args:{p_quantidade:60,p_assinatura:"snapshot",p_idempotencia:"operation"}});expect(s.writes).toBe(0);
 });
 it("não confirma uma prévia alterada e retorna o motivo real",async()=>{
  s.fail=true;const r=await adminParcelas(req({...payload,assinatura:"snapshot",idempotencia:"operation"}),env);expect(r?.status).toBe(409);expect(await r!.json()).toMatchObject({erro:expect.stringContaining("mudou")});
 });
 it("não permite renegociar sem sessão ou permissão financeira",async()=>{
  s.session=false;expect((await adminParcelas(req(payload),env))?.status).toBe(401);s.session=true;s.allowed=false;expect((await adminParcelas(req(payload),env))?.status).toBe(403);expect(s.rpcs).toEqual([]);
 });
});
