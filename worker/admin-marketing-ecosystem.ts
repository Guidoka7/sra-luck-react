import { exigirAdmin, PERMISSOES_ADMIN } from "./admin-auth";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { UFS_BR, modalidadeComprovada } from "./cliente-geografia";

/**
 * Contratos agregados do Dev Console Marketing (somente leitura).
 * Não retorna CPF, e-mail, telefone, nome, IDs ou payload de cliente.
 * Cidade declarada no Perfil não é geocoordenada: mapa de calor requer
 * geocodificação IBGE independente antes de desenhar posições.
 */
const PAGE_SIZE = 1000, MAX_PAGES = 100;
type Row = Record<string, any>;
type Db = ReturnType<typeof createServiceSupabaseClient>;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});

function anoValido(value: string | null): number | null {
  const year=value===null ? new Date().getFullYear() : Number(value);
  return Number.isInteger(year)&&year>=2020&&year<=2100 ? year : null;
}
export async function paginarMarketing<T>(
  db: Db, table: "clientes" | "novas_vendas", campos: string, year: number,
  col: "created_at" | "data_venda", filter?: (q:any)=>any,
): Promise<T[]> {
  const out:T[]=[];
  // Datas da empresa usam America/Sao_Paulo (UTC-03 a partir de 2020).
  const inicio=`${year}-01-01T03:00:00Z`, fim=`${year+1}-01-01T03:00:00Z`;
  for(let page=0;page<MAX_PAGES;page++){
    let query=db.from(table).select(campos).gte(col,inicio).lt(col,fim);
    if(filter)query=filter(query);
    const {data,error}=await query.order(col,{ascending:true}).order("id",{ascending:true}).range(page*PAGE_SIZE,(page+1)*PAGE_SIZE-1);
    if(error)throw new Error("FONTE_MARKETING_NAO_DISPONIVEL");
    const rows=(data||[]) as T[];
    out.push(...rows);
    if(rows.length<PAGE_SIZE)return out;
  }
  throw new Error("LIMITE_MARKETING_EXCEDIDO_SEM_PAGINACAO_TOTAL");
}
type ClienteMin={cidade_origem?:string|null;uf_origem?:string|null;municipio_ibge?:string|null;modalidade_venda?:string|null;valor_contrato?:number|null;status_contrato?:string|null;ativo?:boolean|null};
export function agruparLocalizacao(clientes:ClienteMin[]) {
 const pontos=new Map<string,{uf:string;cidade:string;municipioIbge:string|null;clientes:number;online:number;presencial:number;semModalidade:number}>();
 let comLocalizacao=0,semLocalizacao=0,semCarta=0,semContrato=0;
 for(const c of clientes){
  if(c.ativo===false||c.status_contrato==="cancelado"){semContrato++;continue;}
  // Carta com valor de cadastro não é prova de venda fechada; o nome da métrica é explícito.
  if(!Number.isFinite(Number(c.valor_contrato))||Number(c.valor_contrato)<=0){semCarta++;continue;}
  const cidade=String(c.cidade_origem||"").trim().replace(/\s+/g," ");
  const uf=String(c.uf_origem||"").trim().toUpperCase();
  if(!cidade||cidade.length>120||!UFS_BR.has(uf)){semLocalizacao++;continue;}
  comLocalizacao++;
  const ibge=/^\d{7}$/.test(String(c.municipio_ibge||""))?String(c.municipio_ibge):null;
  const key=`${uf}:${cidade.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}`;
  const atual=pontos.get(key)||{uf,cidade,municipioIbge:ibge,clientes:0,online:0,presencial:0,semModalidade:0};
  // Se a mesma cidade vier com códigos IBGE divergentes, não escolher um arbitrariamente.
  if(atual.municipioIbge!==ibge) atual.municipioIbge=null;
  atual.clientes++;
  const modalidade=modalidadeComprovada(c.modalidade_venda);
  if(modalidade)atual[modalidade]++;
  else atual.semModalidade++;
  pontos.set(key,atual);
 }
 return {pontos:[...pontos.values()].sort((a,b)=>b.clientes-a.clientes||a.uf.localeCompare(b.uf)||a.cidade.localeCompare(b.cidade)),
   cobertura:{comLocalizacao,semLocalizacao,semCarta,semContrato}};
}
type NegocioMin={rd_station_id?:string|null;rd_status?:string|null;origem_venda?:string|null;campanha_local?:string|null;tipo_venda?:string|null;valor_contrato?:number|null};
export function agruparNegociosRd(rows:NegocioMin[]) {
 const registros=new Map<string,{origem:string;campanha:string;modalidade:string;negociosGanhos:number;valorDeclarado:number}>();
 const ids=new Set<string>();let semOrigem=0;
 for(const v of rows){
  if(v.rd_status!=="won"||!v.rd_station_id||ids.has(v.rd_station_id))continue;
  ids.add(v.rd_station_id);
  const origem=String(v.origem_venda||"").trim().slice(0,120)||"Não informada";
  const campanha=String(v.campanha_local||"").trim().slice(0,120)||"Não informada";
  const modalidade=modalidadeComprovada(v.tipo_venda)||"não informada";
  if(origem==="Não informada")semOrigem++;
  const key=JSON.stringify([origem,campanha,modalidade]);
  const atual=registros.get(key)||{origem,campanha,modalidade,negociosGanhos:0,valorDeclarado:0};
  atual.negociosGanhos++;
  const valor=Number(v.valor_contrato);
  if(Number.isFinite(valor)&&valor>0)atual.valorDeclarado+=valor;
  registros.set(key,atual);
 }
 return {registros:[...registros.values()].sort((a,b)=>b.negociosGanhos-a.negociosGanhos),cobertura:{negociosGanhos:ids.size,semOrigem}};
}
export async function marketingEcossistemaApi(request:Request,env:Env):Promise<Response|null>{
 const u=new URL(request.url),path=u.pathname;
 if(!path.startsWith("/api/admin/marketing/"))return null;
 if(!["/api/admin/marketing/vendas-mapa","/api/admin/marketing/vendas-relatorio"].includes(path))return json({erro:"Rota do Marketing ainda não implementada."},404);
 if(request.method!=="GET")return json({erro:"Apenas leitura autorizada."},405);
 const gate=await exigirAdmin(request,env,[PERMISSOES_ADMIN.RELATORIOS_VISUALIZAR]);
 if(gate)return gate;
 const ano=anoValido(u.searchParams.get("ano"));
 if(!ano)return json({erro:"Ano inválido (2020–2100)."},400);
 try{
  const db=createServiceSupabaseClient(env);
  if(path.endsWith("/vendas-mapa")){
   const rows=await paginarMarketing<ClienteMin>(db,"clientes","id,uf_origem,cidade_origem,municipio_ibge,modalidade_venda,valor_contrato,status_contrato,ativo,created_at",ano,"created_at");
   const resultado=agruparLocalizacao(rows);
   return json({pontos:resultado.pontos,ano,disponivel:resultado.pontos.length>0,
     status:resultado.pontos.length?"parcial":"aguardando_localizacao",
     metrica:"clientes_cadastradas_com_carta",origem:"clientes",cobertura:{lidos:rows.length,...resultado.cobertura},
     aviso:"Cidade informada no Perfil, sem coordenadas verificadas. Cliente com carta cadastrada não comprova venda efetivamente fechada."});
  }
  const rows=await paginarMarketing<NegocioMin>(db,"novas_vendas","id,rd_station_id,rd_status,origem_venda,campanha_local,tipo_venda,valor_contrato,data_venda",ano,"data_venda",q=>q.eq("rd_status","won"));
  const resultado=agruparNegociosRd(rows);
  return json({registros:resultado.registros,ano,disponivel:resultado.registros.length>0,
    status:resultado.registros.length?"parcial":"sem_negocios_ganhos",
    metrica:"negocios_ganhos_rd",origem:"novas_vendas",cobertura:{lidos:rows.length,...resultado.cobertura},
    aviso:"Negócios ganhos no RD: não confundir com contratos efetivamente assinados, clientes cadastradas ou receita recebida."});
 }catch{
  return json({erro:"Não foi possível consultar a fonte de Marketing sem reduzir a cobertura.",codigo:"MARKETING_FONTE_INDISPONIVEL"},503);
 }
}
