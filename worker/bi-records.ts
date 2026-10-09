import { RECORD_ENTITIES, DATE_FIELDS, type BiRecord, type BiRecordsResponse } from '../src/features/bi/report-contract';
import { createServiceSupabaseClient, type Env } from './supabase';
const json = (body: unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const nativeFilters = { pipeline:'pipeline_id',stage:'stage_id',source:'source_id',campaign:'campaign_id',owner:'owner_id',status:'status' } as const;
function dateKey(value: unknown): string | null {
 if (typeof value !== 'string') return null;
 if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.isFinite(Date.parse(value)) ? value : null;
 const date = new Date(value);
 if (!Number.isFinite(date.getTime())) return null;
 const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(key => parts.find(p => p.type === key)!.value).join('-');
}
export function parseRecordQuery(params: URLSearchParams) {
 const entity = params.get('entity') ?? 'deals';
 if (!(RECORD_ENTITIES as readonly string[]).includes(entity)) throw new Error('Entidade de dados inválida.');
 const dateField = params.get('dateField') ?? 'created_at';
 if (!(DATE_FIELDS as readonly string[]).includes(dateField)) throw new Error('Referência temporal inválida.');
 const start = params.get('start') || ''; const end = params.get('end') || '';
 for (const date of [start,end]) if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)) throw new Error('Informe uma data válida.');
 if (start && end && start > end) throw new Error('A data inicial deve anteceder a data final.');
 const year = params.get('year') || ''; const month = params.get('month') || ''; const day = params.get('day') || '';
 if (year && !/^\d{4}$/.test(year) || month && (!/^\d{1,2}$/.test(month) || +month<1 || +month>12) || day && (!/^\d{1,2}$/.test(day) || +day<1 || +day>31)) throw new Error('Recorte de calendário inválido.');
 const cursor = params.get('cursor') || '';
 if (cursor && !/^[A-Za-z0-9_-]{1,160}$/.test(cursor)) throw new Error('Cursor inválido.');
 const search = (params.get('search') || '').trim();
 if (search.length > 100) throw new Error('Busca muito longa.');
 const filters: Record<string,string> = {};
 for (const [key,field] of Object.entries(nativeFilters)) {
  const value = params.get(key) || '';
  if (value.length>160) throw new Error('Filtro inválido.');
  if (value) filters[field]=value;
 }
 return { entity,dateField,start,end,year,month,day,cursor,search,filters };
}
export function matchesRecord(data: Record<string,unknown>,query: ReturnType<typeof parseRecordQuery>) {
 if (query.search && !`${data.id ?? ''} ${data.name ?? ''} ${data.subject ?? ''}`.toLocaleLowerCase('pt-BR').includes(query.search.toLocaleLowerCase('pt-BR'))) return false;
 if (Object.entries(query.filters).some(([field,value]) => String(data[field] ?? '') !== value)) return false;
 if (query.start || query.end || query.year || query.month || query.day) {
  const date = dateKey(data[query.dateField]);
  if (!date || query.start && date<query.start || query.end && date>query.end || query.year && date.slice(0,4)!==query.year || query.month && +date.slice(5,7)!==+query.month || query.day && +date.slice(8,10)!==+query.day) return false;
 }
 return true;
}
/** Chamado somente depois da autenticação/permissão comum do adminBi. */
export async function biRecords(request: Request,env: Env) {
 let query: ReturnType<typeof parseRecordQuery>;
 try { query=parseRecordQuery(new URL(request.url).searchParams); }
 catch (error) { return json({erro:error instanceof Error ? error.message : 'Filtros inválidos.'},400); }
 try {
  const db=createServiceSupabaseClient(env);
  const {data:source,error}=await db.from('bi_sources').select('id,mapping_version').eq('active',true).maybeSingle();
  if (error) throw error;
  if (!source) return json({records:[],nextCursor:null,sourceConfigured:false,mappingVersion:null,scanned:0} satisfies BiRecordsResponse);
  const records: BiRecord[]=[]; let cursor=query.cursor; let scanned=0; let more=true;
  // Paginação por ID, com limite de trabalho explícito e cursor de continuação.
  // Nunca descartar silenciosamente registros após a primeira página da API.
  for (let batch=0;batch<10 && records.length<100 && more;batch++) {
   let page=db.from('bi_records').select('external_id,data,source_updated_at').eq('source_id',source.id).eq('entity',query.entity).order('external_id',{ascending:true}).limit(201);
   if (cursor) page=page.gt('external_id',cursor);
   const {data:rows,error:pageError}=await page;
   if (pageError) throw pageError;
   const values=rows ?? []; more=values.length>200;
   const consume=values.slice(0,200);
   for (let index=0;index<consume.length;index++) {
    const row=consume[index]; cursor=row.external_id; scanned++;
    if (row.data && typeof row.data==='object' && !Array.isArray(row.data) && matchesRecord(row.data,query)) records.push({id:row.external_id,data:row.data,sourceUpdatedAt:row.source_updated_at});
    if (records.length===100) { more=index<consume.length-1 || more; break; }
   }
   if (!consume.length) more=false;
  }
  return json({records,nextCursor:more?cursor:null,sourceConfigured:true,mappingVersion:source.mapping_version,scanned} satisfies BiRecordsResponse);
 } catch { return json({erro:'Não foi possível consultar os registros do BI.',codigo:'BI_STORAGE_UNAVAILABLE'},503); }
}
