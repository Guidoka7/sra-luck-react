import { marketingPeriodRange, parseMarketingMonth } from "../src/lib/marketingPeriod";
import { exigirAdmin, PERMISSOES_ADMIN } from "./admin-auth";
import { createServiceSupabaseClient, type Env } from "./supabase";
import { UFS_BR, modalidadeComprovada } from "./cliente-geografia";
import { colunaRegiaoAusente, semColunaRegiao } from "./regiao-compat";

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

function anoValido(value: string | null): number | null | undefined {
  if(value==="todos")return null;
  const year=value===null ? new Date().getFullYear() : Number(value);
  return Number.isInteger(year)&&year>=2020&&year<=2100 ? year : undefined;
}
export async function paginarMarketing<T>(
  db: Db, table: "clientes" | "novas_vendas", campos: string, year: number|null,
  col: "created_at" | "data_venda" | "data_fechamento_contrato", filter?: (q:any)=>any, mes:number|null=null, semFiltroTemporal=false,
): Promise<T[]> {
  const out:T[]=[];
  // Datas da empresa usam America/Sao_Paulo (UTC-03 a partir de 2020).
  if(year===null&&mes!==null)throw new Error("PERIODO_MARKETING_INVALIDO");
  const periodo=year===null?null:marketingPeriodRange(year,mes);
  for(let page=0;page<MAX_PAGES;page++){
    const buscar=async(regiao:boolean)=>{
      let query=db.from(table).select(regiao?campos:semColunaRegiao(campos));
      if(!semFiltroTemporal){
        if(periodo)query=query.gte(col,col==="data_fechamento_contrato"?periodo.inicio.slice(0,10):periodo.inicio).lt(col,col==="data_fechamento_contrato"?periodo.fim.slice(0,10):periodo.fim);
        else query=query.not(col,"is",null); // Todos os anos: apenas dados com data registrada.
      }
      if(filter)query=filter(query);
      return query.order(col,{ascending:true}).order("id",{ascending:true}).range(page*PAGE_SIZE,(page+1)*PAGE_SIZE-1);
    };
    let {data,error}=await buscar(true);
    if(table==="clientes"&&colunaRegiaoAusente(error))({data,error}=await buscar(false));
    if(error)throw new Error("FONTE_MARKETING_NAO_DISPONIVEL");
    const rows=(data||[]) as T[];
    out.push(...rows);
    if(rows.length<PAGE_SIZE)return out;
  }
  throw new Error("LIMITE_MARKETING_EXCEDIDO_SEM_PAGINACAO_TOTAL");
}
type ClienteMin={id?:string;data_fechamento_contrato?:string|null;cidade_origem?:string|null;uf_origem?:string|null;regiao_origem?:string|null;municipio_ibge?:string|null;modalidade_venda?:string|null;valor_contrato?:number|null;status_contrato?:string|null;ativo?:boolean|null};
export function agruparLocalizacao(clientes:ClienteMin[],opts:{somenteComCarta?:boolean;incluirCancelados?:boolean}={}) {
 const pontos=new Map<string,{uf:string;cidade:string;regioes:Record<string,number>;municipioIbge:string|null;clientes:number;online:number;presencial:number;semModalidade:number}>();
 const clientesVistos=new Set<string>();
 let comLocalizacao=0,semLocalizacao=0,semCarta=0,semContrato=0;
 for(const c of clientes){
  if(c.id && clientesVistos.has(c.id))continue;
  if(c.id)clientesVistos.add(c.id);
  if(!opts.incluirCancelados&&(c.ativo===false||c.status_contrato==="cancelado")){semContrato++;continue;}
  // Carta com valor de cadastro não é prova de venda fechada; o nome da métrica é explícito.
  if(opts.somenteComCarta!==false&&(!Number.isFinite(Number(c.valor_contrato))||Number(c.valor_contrato)<=0)){semCarta++;continue;}
  const cidade=String(c.cidade_origem||"").trim().replace(/\s+/g," ");
  const uf=String(c.uf_origem||"").trim().toUpperCase();
  if(!cidade||cidade.length>120||!UFS_BR.has(uf)){semLocalizacao++;continue;}
  comLocalizacao++;
  const ibge=/^\d{7}$/.test(String(c.municipio_ibge||""))?String(c.municipio_ibge):null;
  const key=`${uf}:${cidade.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}`;
  const atual=pontos.get(key)||{uf,cidade,regioes:{},municipioIbge:ibge,clientes:0,online:0,presencial:0,semModalidade:0};
  const regiao=String(c.regiao_origem||"").trim().replace(/\\s+/g," ");
  if(regiao)atual.regioes[regiao]=(atual.regioes[regiao]||0)+1;
  // Se a mesma cidade vier com códigos IBGE divergentes, não escolher um arbitrariamente.
  if(atual.municipioIbge!==ibge) atual.municipioIbge=null;
  atual.clientes++;
  const modalidade=modalidadeComprovada(c.modalidade_venda);
  if(modalidade)atual[modalidade]++;
  else atual.semModalidade++;
  pontos.set(key,atual);
 }
 return {pontos:[...pontos.values()].map(({regioes,...p})=>Object.keys(regioes).length?{...p,regioes}:p).sort((a,b)=>b.clientes-a.clientes||a.uf.localeCompare(b.uf)||a.cidade.localeCompare(b.cidade)),
   cobertura:{comLocalizacao,semLocalizacao,semCarta,semContrato}};
}
type VendaVinculada={cliente_id:string|null;rd_station_id:string|null};
/**
 * O mapa de VENDAS exige vínculo real entre RD ganho e cliente.
 * Um cadastro com carta de crédito, isoladamente, não é venda concluída.
 * Sem FK ligada, devolve mapa vazio em vez de contar clientes arbitrárias.
 */
export async function carregarClientesComVendaGanha(db:Db,ano:number|null,mes:number|null=null){
 const vendas=await paginarMarketing<VendaVinculada>(db,"novas_vendas",
  "id,cliente_id,rd_station_id,data_venda",ano,"data_venda",
  q=>q.eq("rd_status","won").not("cliente_id","is",null).not("rd_station_id","is",null),mes,true);
 const ids=[...new Set(vendas.map(v=>v.cliente_id).filter((id):id is string=>typeof id==="string"&&id.length>0))];
 const clientes:ClienteMin[]=[];
 // Busca em blocos limitados; nenhuma coluna pessoal é selecionada.
 for(let i=0;i<ids.length;i+=150){
  const campos="id,data_fechamento_contrato,uf_origem,cidade_origem,regiao_origem,municipio_ibge,modalidade_venda,valor_contrato,status_contrato,ativo";
  const buscar=(comRegiao:boolean)=>db.from("clientes").select(comRegiao?campos:semColunaRegiao(campos)).in("id",ids.slice(i,i+150));
  let {data,error}=await buscar(true);
  if(colunaRegiaoAusente(error))({data,error}=await buscar(false));
  if(error)throw new Error("VINCULO_CLIENTE_GANHO_INDISPONIVEL");
  clientes.push(...((data||[]) as ClienteMin[]));
 }
 if(clientes.length!==ids.length)throw new Error("CLIENTE_VINCULADA_INCONSISTENTE");
 const periodo=ano===null?null:marketingPeriodRange(ano,mes);
 const noPeriodo=clientes.filter(c=>c.data_fechamento_contrato&&(!periodo||(c.data_fechamento_contrato>=periodo.inicio.slice(0,10)&&c.data_fechamento_contrato<periodo.fim.slice(0,10))));
 const noPeriodoIds=new Set(noPeriodo.map(c=>c.id));
 return {clientes:noPeriodo,vendasVinculadas:vendas.filter(v=>noPeriodoIds.has(v.cliente_id??undefined)).length,clientesDistintas:noPeriodo.length};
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
 if(!["/api/admin/marketing/vendas-mapa","/api/admin/marketing/vendas-relatorio","/api/admin/marketing/evolucao"].includes(path))return json({erro:"Rota do Marketing ainda não implementada."},404);
 if(request.method!=="GET")return json({erro:"Apenas leitura autorizada."},405);
 const gate=await exigirAdmin(request,env,[PERMISSOES_ADMIN.RELATORIOS_VISUALIZAR]);
 if(gate)return gate;
 const ano=anoValido(u.searchParams.get("ano"));
 if(ano===undefined)return json({erro:"Ano inválido (2020–2100 ou todos)."},400);
 const mesRaw=u.searchParams.get("mes"),mes=parseMarketingMonth(mesRaw);
 if(mesRaw!==null&&mes===null)return json({erro:"Mês inválido (1–12)."},400);
 if(ano===null&&mes!==null)return json({erro:"Selecione um ano específico para filtrar por mês."},400);
 try{
  const db=createServiceSupabaseClient(env);
  if(path.endsWith("/vendas-mapa")){
   const tipo=u.searchParams.get("tipo")||"contratos";
   if(tipo!=="clientes"&&tipo!=="contratos")return json({erro:"Camada inválida."},400);
   if(tipo==="clientes"){
    // Cadastro é uma métrica independente de negócios ganhos: não misturar.
    const rows=await paginarMarketing<ClienteMin>(db,"clientes",
      "id,uf_origem,cidade_origem,regiao_origem,municipio_ibge,modalidade_venda,valor_contrato,status_contrato,ativo,data_fechamento_contrato",
      ano,"data_fechamento_contrato",undefined,mes);
    const resultado=agruparLocalizacao(rows,{somenteComCarta:false,incluirCancelados:true});
    return json({pontos:resultado.pontos,ano,mes,disponivel:resultado.pontos.length>0,
      status:resultado.pontos.length?"parcial":"aguardando_localizacao",
      metrica:"clientes_cadastradas",origem:"clientes",tipoRegistro:"clientes",
      cobertura:{lidos:rows.length,...resultado.cobertura},
      aviso:"Clientes reais cadastradas, inclusive inativas; modalidade informada no Perfil. Não são vendas confirmadas nem contratos assinados."});
   }
   const vinculadas=await carregarClientesComVendaGanha(db,ano,mes);
   const resultado=agruparLocalizacao(vinculadas.clientes);
   return json({pontos:resultado.pontos,ano,mes,disponivel:resultado.pontos.length>0,
     status:resultado.pontos.length?"parcial":vinculadas.vendasVinculadas===0?"sem_vinculo_rd_cliente":"aguardando_localizacao",
     metrica:"clientes_com_negocio_ganho_rd_vinculado",origem:"novas_vendas_won+clientes",tipoRegistro:"contratos",
     cobertura:{vendasGanhasVinculadas:vinculadas.vendasVinculadas,
       clientesDistintas:vinculadas.clientesDistintas,...resultado.cobertura},
     aviso:"Somente clientes vinculadas a negócios ganhos no RD e com localidade declarada. Ganho no RD não comprova assinatura ou recebimento; sem coordenadas validadas não há pontos geográficos."});
  }
  if(path.endsWith("/evolucao")){
    const tipo=u.searchParams.get("tipo")||"clientes",canal=u.searchParams.get("canal")||"ambos",uf=(u.searchParams.get("uf")||"").toUpperCase();
    if(!["clientes","contratos"].includes(tipo)||!["ambos","online","presencial"].includes(canal)||(uf&&!UFS_BR.has(uf)))return json({erro:"Filtro inválido"},400);
    const rows=tipo==="clientes"?await paginarMarketing<ClienteMin>(db,"clientes","id,data_fechamento_contrato,modalidade_venda,uf_origem",ano,"data_fechamento_contrato"):(await carregarClientesComVendaGanha(db,ano)).clientes;
    const meses=Array.from({length:12},(_,i)=>({mes:i+1,total:0,online:0,presencial:0}));
    const ids=new Set<string>();
    for(const c of rows){
      if(!c.id||ids.has(c.id))continue;
      ids.add(c.id);
      const dt=String(c.data_fechamento_contrato||"");
      const mes=Number(dt.slice(5,7)),mod=modalidadeComprovada(c.modalidade_venda);
      if(!/^\d{4}-\d{2}-\d{2}/.test(dt)||Number(dt.slice(0,4))!==ano||mes<1||mes>12||!mod||(uf&&c.uf_origem!==uf)||(canal!=="ambos"&&canal!==mod))continue;
      meses[mes-1].total++;meses[mes-1][mod]++;
    }
    return json({ano,tipo,canal,uf,meses,metrica:tipo==="clientes"?"clientes_com_fechamento":"clientes_vinculadas_rd_won",aviso:"Clientes distintas com fechamento e modalidade documentados; negócio ganho não comprova assinatura."});
  }
  const rows=await paginarMarketing<NegocioMin>(db,"novas_vendas","id,rd_station_id,rd_status,origem_venda,campanha_local,tipo_venda,valor_contrato,data_venda",ano,"data_venda",q=>q.eq("rd_status","won"),mes);
  const resultado=agruparNegociosRd(rows);
  return json({registros:resultado.registros,ano,mes,disponivel:resultado.registros.length>0,
    status:resultado.registros.length?"parcial":"sem_negocios_ganhos",
    metrica:"negocios_ganhos_rd",origem:"novas_vendas",cobertura:{lidos:rows.length,...resultado.cobertura},
    aviso:"Negócios ganhos no RD: não confundir com contratos efetivamente assinados, clientes cadastradas ou receita recebida."});
 }catch{
  return json({erro:"Não foi possível consultar a fonte de Marketing sem reduzir a cobertura.",codigo:"MARKETING_FONTE_INDISPONIVEL"},503);
 }
}
