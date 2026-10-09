import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({db:vi.fn(),source:null as null|{id:string;mapping_version:number},rows:[] as {external_id:string;data:Record<string,unknown>;source_updated_at:null}[],error:null as unknown}));
vi.mock('./supabase',()=>({createServiceSupabaseClient:mocks.db}));
import {biRecords,matchesRecord,parseRecordQuery} from './bi-records';
import type {Env} from './supabase';
import type {BiRecordsResponse} from '../src/features/bi/report-contract';
const env={} as Env;
const request=(query='')=>new Request(`https://test.local/api/admin/bi/records?${query}`);
const tables:string[]=[];
beforeEach(()=>{
 mocks.source={id:'source-a',mapping_version:1};mocks.rows=[];mocks.error=null;tables.length=0;vi.clearAllMocks();
 mocks.db.mockReturnValue({from:(table:string)=>{tables.push(table);let cursor='';let limit=0;const q:any={select:()=>q,eq:()=>q,order:()=>q,gt:(_key:string,value:string)=>{cursor=value;return q;},limit:(n:number)=>{limit=n;return q;},maybeSingle:async()=>({data:mocks.source,error:mocks.error}),then:(resolve:(data:unknown)=>void)=>resolve({data:mocks.rows.filter(row=>row.external_id>cursor).slice(0,limit),error:mocks.error})};return q;}});
});
describe('consulta real e paginada dos registros BI',()=>{
 it('não consulta tabelas operacionais e não inventa zeros sem fonte ativa',async()=>{mocks.source=null;const r=await biRecords(request(),env);expect(await r.json()).toMatchObject({records:[],sourceConfigured:false,nextCursor:null});expect(tables).toEqual(['bi_sources']);});
 it('paginação acima de 100 registros não repete nem perde IDs',async()=>{
  mocks.rows=Array.from({length:205},(_,i)=>({external_id:String(i).padStart(4,'0'),data:{id:String(i).padStart(4,'0'),name:`Negociação ${i}`},source_updated_at:null}));
  const rows:string[]=[];let cursor='';do {const result=await (await biRecords(request(`entity=deals&cursor=${cursor}`),env)).json() as {records:{id:string}[];nextCursor:string|null};rows.push(...result.records.map(row=>row.id));cursor=result.nextCursor||'';}while(cursor);
  expect(rows).toEqual(mocks.rows.map(row=>row.external_id));expect(new Set(rows).size).toBe(205);expect(new Set(tables)).toEqual(new Set(['bi_sources','bi_records']));
 });
 it('filtro encontra registros além da primeira página, sem limitar a amostra',async()=>{mocks.rows=Array.from({length:205},(_,i)=>({external_id:String(i).padStart(4,'0'),data:{id:String(i),name:i===204?'Encontrar':'Outro'},source_updated_at:null}));const result=await (await biRecords(request('search=Encontrar'),env)).json() as BiRecordsResponse;expect(result.records.map(row=>row.id)).toEqual(['0204']);expect(result.nextCursor).toBeNull();});
 it('oferece continuação mesmo quando um lote inteiro não corresponde aos filtros',async()=>{mocks.rows=Array.from({length:2101},(_,i)=>({external_id:String(i).padStart(4,'0'),data:{name:i===2100?'Encontrar':'Outro'},source_updated_at:null}));const first=await (await biRecords(request('search=Encontrar'),env)).json() as BiRecordsResponse;expect(first.records).toEqual([]);expect(first.nextCursor).toBe('1999');const second=await (await biRecords(request(`search=Encontrar&cursor=${first.nextCursor}`),env)).json() as BiRecordsResponse;expect(second.records.map(row=>row.id)).toEqual(['2100']);});
 it('recusa datas impossíveis, janela invertida, entidade e cursor inválidos',async()=>{for(const query of ['start=2026-02-30','start=2026-10-02&end=2026-10-01','entity=parcelas','cursor=x%20y','month=13','dateField=updated_at'])expect((await biRecords(request(query),env)).status).toBe(400);expect(mocks.db).not.toHaveBeenCalled();});
 it('datas inclusivas usam o calendário de Brasília e excluem data desconhecida',()=>{const q=parseRecordQuery(new URLSearchParams('start=2026-09-30&end=2026-09-30'));expect(matchesRecord({created_at:'2026-10-01T01:30:00Z'},q)).toBe(true);expect(matchesRecord({created_at:'2026-10-01T03:00:00Z'},q)).toBe(false);expect(matchesRecord({},q)).toBe(false);});
 it('não disfarça falha do armazenamento como resultado vazio',async()=>{mocks.error={message:'database failure'};expect((await biRecords(request(),env)).status).toBe(503);});
});
