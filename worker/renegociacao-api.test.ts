import { beforeEach, describe, expect, it, vi } from "vitest";
const s=vi.hoisted(()=>({session:true,allowed:true,rpcs:[] as {name:string;args:any}[],writes:0,fail:false}));
vi.mock("./session",()=>({ADMIN_COOKIE_NAME:"admin_session",getCookie:()=>"test",verificarTokenAdmin:async()=>s.session?{adminId:"qa"}:null}));
vi.mock("./admin-auth",()=>({PERMISSOES_ADMIN:{FINANCEIRO_BAIXA_MANUAL:"financeiro"},buscarColaboradorAdminAtivo:async()=>({id:"qa"}),temPermissaoAdmin:()=>s.allowed}));
vi.mock("./supabase",()=>({createServiceSupabaseClient:()=>({
 from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,limit:()=>q,order:()=>q,maybeSingle:async()=>({data:table==="clientes"?{id:"cliente",valor_contrato:20000}:null,error:null}),update:()=>{s.writes++;return q;},then:(resolve:any)=>Promise.resolve({data:table==="boletos"?[{id:"antiga",numero_parcela:1,total_parcelas:64,status:"pago"}]:[],error:null}).then(resolve)};return q;},
 rpc:async(name:string,args:any)=>{s.rpcs.push({name,args});return s.fail?{data:null,error:{message:"O financeiro mudou desde a prévia"}}:{data:name==="previa_renegociacao_cliente"?{assinatura:"snapshot",saldo:32043.35,creditoAnterior:3356.65}:{quantidade:60,saldo:32043.35,boletos:[{numero_parcela:1,total_parcelas:60}]},error:null};},
 channel:()=>({send:async()=>{}})
})}));
import { adminParcelas } from "./admin-parcelas";
const payload={quantidadeParcelas:64,renegociarParaParcelas:60,valorContrato:20000,taxaPercentual:77,primeiroVencimento:"2026-11-30"};
const env={CLIENTE_SESSION_SECRET:"qa-only"} as any;
const req=(body:any)=>new Request("https://test.local/api/admin/clientes/cliente/boletos",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{s.session=true;s.allowed=true;s.rpcs=[];s.writes=0;s.fail=false;});
describe("renegociação real pela API",()=>{
 it("confere o saldo sem gravar e usa a prévia autoritativa",async()=>{
  const r=await adminParcelas(req({...payload,previa:true}),env);expect(r?.status).toBe(200);expect(await r!.json()).toMatchObject({previa:{creditoAnterior:3356.65,saldo:32043.35}});expect(s.writes).toBe(0);expect(s.rpcs[0]).toMatchObject({name:"previa_renegociacao_cliente",args:{p_quantidade:60}});
 });
 it("confirma 60 com assinatura e idempotência, sem chamar o reajuste legado",async()=>{
  const r=await adminParcelas(req({...payload,assinatura:"snapshot",idempotencia:"operation"}),env);expect(r?.status).toBe(200);expect(s.rpcs).toHaveLength(1);expect(s.rpcs[0]).toMatchObject({name:"renegociar_plano_financeiro_v3",args:{p_quantidade:60,p_assinatura:"snapshot",p_idempotencia:"operation"}});expect(s.writes).toBe(0);
 });
 it("não confirma uma prévia alterada e retorna o motivo real",async()=>{
  s.fail=true;const r=await adminParcelas(req({...payload,assinatura:"snapshot",idempotencia:"operation"}),env);expect(r?.status).toBe(409);expect(await r!.json()).toMatchObject({erro:expect.stringContaining("mudou")});
 });
 it("não permite renegociar sem sessão ou permissão financeira",async()=>{
  s.session=false;expect((await adminParcelas(req(payload),env))?.status).toBe(401);s.session=true;s.allowed=false;expect((await adminParcelas(req(payload),env))?.status).toBe(403);expect(s.rpcs).toEqual([]);
 });
});
