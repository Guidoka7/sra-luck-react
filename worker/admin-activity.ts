import { createServiceSupabaseClient, type Env } from "./supabase";
import { pseudonymizeActorId } from "./logger";
const DAY = 86_400_000;
const PAGE = 500;
const CAP = 10_000;
type Row = Record<string, any>;
type Source = { data: Row[]; disponivel: boolean; limitado: boolean; total: number | null };
function countBy(rows: Row[], key: string) {
  const map = new Map<string, number>();
  for (const r of rows) map.set(String(r[key] || "Não informado"), (map.get(String(r[key] || "Não informado")) || 0) + 1);
  return [...map].sort((a,b)=>b[1]-a[1]).map(([nome,total])=>({nome,total}));
}
async function collect(query: () => any): Promise<Source> {
  const rows: Row[] = []; let total: number | null = null;
  for (let start=0; start<CAP; start+=PAGE) {
    let r: any;
    try { r=await query().range(start, start+PAGE-1); } catch { return {data:rows,disponivel:false,limitado:true,total}; }
    if (r.error) return {data:rows,disponivel:false,limitado:true,total};
    if (Number.isSafeInteger(r.count)) total=r.count;
    const page: Row[]=r.data||[]; rows.push(...page);
    if (page.length<PAGE || (total!==null&&rows.length>=total)) return {data:rows,disponivel:true,limitado:total!==null&&rows.length<total,total:total??rows.length};
  }
  return {data:rows,disponivel:true,limitado:total===null||total>rows.length,total};
}
export async function adminActivityReport(request: Request, env: Env) {
  const dias=Number(new URL(request.url).searchParams.get("dias")||7);
  if (!Number.isInteger(dias)||dias<1||dias>90) return {status:400,body:{erro:"Informe um período entre 1 e 90 dias."}};
  const ate=new Date().toISOString(),desde=new Date(Date.parse(ate)-dias*DAY).toISOString();
  const db=createServiceSupabaseClient(env);
  const [team,access,errors,changes]=await Promise.all([
    db.from("colaboradores").select("id,auth_user_id,nome,email,cargo,ativo,permissoes").order("nome").limit(1000),
    collect(()=>db.from("monitoramento_acessos").select("id,criado_em,actor_id,tela,rota,sessao_id,device_type,display_mode",{count:"exact"}).eq("actor_type","admin").gte("criado_em",desde).lte("criado_em",ate).order("criado_em",{ascending:false}).order("id",{ascending:false})),
    collect(()=>db.from("monitoramento_erros").select("id,criado_em,actor_id,actor_type,nivel,codigo,mensagem,rota,metodo,status_http,request_id",{count:"exact"}).or("actor_type.eq.admin,and(actor_type.eq.anonymous,rota.like./admin%)").neq("nivel","info").gte("criado_em",desde).lte("criado_em",ate).order("criado_em",{ascending:false}).order("id",{ascending:false})),
    collect(()=>db.from("logs_alteracoes").select("id,created_at,usuario,acao,entidade,entidade_id",{count:"exact"}).gte("created_at",desde).lte("created_at",ate).order("created_at",{ascending:false}).order("id",{ascending:false})),
  ]);
  if (team.error) return {status:503,body:{erro:"Não foi possível carregar a equipe. Tente atualizar novamente."}};
  const people=team.data||[],aliases=new Map<string,Row>(),errorAliases=new Map<string,Row>();
  for (const c of people) {
    for (const id of [c.id,c.auth_user_id].filter(Boolean)) {
      for (const value of [id,`admin:${id}`,`actor:${id}`,`staff:${id}`]) aliases.set(value,c);
      const pseudo=await pseudonymizeActorId(id,env);if(pseudo)errorAliases.set(pseudo,c);
    }
  }
  const person=(id:unknown)=>typeof id==='string'?aliases.get(id):undefined;
  const errorPerson=(id:unknown)=>typeof id==='string'?errorAliases.get(id)||aliases.get(id):undefined;
  const pessoas=people.map(c=>{
    const a=access.data.filter(x=>person(x.actor_id)?.id===c.id),e=errors.data.filter(x=>errorPerson(x.actor_id)?.id===c.id),l=changes.data.filter(x=>person(x.usuario)?.id===c.id);
    return {id:c.id,nome:c.nome,email:c.email,cargo:c.cargo,ativo:c.ativo,permissoes:c.cargo==="administrativo"?["acesso_total"]:Array.isArray(c.permissoes)?c.permissoes:[],ultimoAcesso:a[0]?.criado_em??null,acessos:a.length,totalErros:e.length,totalAlteracoes:l.length,telas:countBy(a,"tela"),erros:e.slice(0,100),alteracoes:l.slice(0,100),ultimosAcessos:a.slice(0,100)};
  });
  const events=[
    ...access.data.map(a=>{const p=person(a.actor_id);return {id:`acesso:${a.id}`,tipo:"acesso",criado_em:a.criado_em,pessoaId:p?.id??null,nome:p?.nome??"Pessoa não associada",origem:"equipe",titulo:a.tela,rota:a.rota,dispositivo:a.device_type};}),
    ...errors.data.map(e=>{const p=errorPerson(e.actor_id);return {id:`erro:${e.id}`,tipo:"erro",criado_em:e.criado_em,pessoaId:p?.id??null,nome:p?.nome??"Pessoa não identificada",origem:"equipe",titulo:e.codigo||"Erro registrado",mensagem:e.mensagem,rota:e.rota,status_http:e.status_http,request_id:e.request_id,nivel:e.nivel};}),
    ...changes.data.map(l=>{const p=person(l.usuario),origem=p?"equipe":/^(sistema|system):/.test(l.usuario||"")?"sistema":String(l.usuario||"").startsWith("cliente:")?"cliente":"nao_identificado";return {id:`alteracao:${l.id}`,tipo:"alteracao",criado_em:l.created_at,pessoaId:p?.id??null,nome:p?.nome??(origem==="sistema"?"Rotina automática":origem==="cliente"?"Ação da cliente":"Autor não associado"),origem,titulo:String(l.acao||"Alteração registrada").replace(/_/g," "),entidade:l.entidade,entidade_id:l.entidade_id};}),
  ].sort((a,b)=>Date.parse(b.criado_em)-Date.parse(a.criado_em));
  const timeline=[...events.filter(x=>x.origem==="equipe").slice(0,400),...events.filter(x=>x.origem!=="equipe").slice(0,200)].sort((a,b)=>Date.parse(b.criado_em)-Date.parse(a.criado_em));
  const fontes={acessos:{disponivel:access.disponivel,limitado:access.limitado,total:access.total,lidos:access.data.length},erros:{disponivel:errors.disponivel,limitado:errors.limitado,total:errors.total,lidos:errors.data.length},alteracoes:{disponivel:changes.disponivel,limitado:changes.limitado,total:changes.total,lidos:changes.data.length}};
  const incompleto=Object.values(fontes).some(x=>!x.disponivel||x.limitado);
  return {status:200,body:{version:2,geradoEm:ate,desde,ate,dias,incompleto,fontes,historicoDisponivel:access.disponivel,
    resumo:{acessos:access.disponivel?access.data.length:null,pessoasAtivas:pessoas.filter(p=>p.acessos||p.totalErros||p.totalAlteracoes).length,erros:errors.disponivel?errors.data.length:null,alteracoes:changes.disponivel?events.filter(x=>x.tipo==="alteracao"&&x.origem==="equipe").length:null,alteracoesAutomaticas:changes.disponivel?events.filter(x=>x.tipo==="alteracao"&&x.origem==="sistema").length:null,semAutorAssociado:events.filter(x=>!x.pessoaId&&x.origem==="equipe"||x.origem==="nao_identificado").length,telasMaisVistas:countBy(access.data,"tela").slice(0,12)},
    pessoas,feed:access.data.slice(0,200).map(a=>({...a,nome:person(a.actor_id)?.nome??null})),errosRecentes:errors.data.slice(0,100),eventos:timeline,eventosLimitados:events.length>timeline.length,limiteEventos:600,
    aviso:incompleto?"Uma ou mais fontes não puderam ser consultadas por completo. Os totais disponíveis podem ser parciais.":access.data.length===0?"Nenhuma abertura de tela do Admin foi registrada neste período. Isso não confirma ausência de uso; a coleta precisa ser validada no navegador.":null}};
}
