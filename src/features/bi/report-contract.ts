import definition from './pbix-report.json';

export interface ReportField { kind: string; table: string; name: string; role: string; label: string; aggregation?: number }
export interface ReportVisual { id: string; type: string; title: string; fields: ReportField[]; position: { x: number; y: number; width: number; height: number } }
export interface ReportPage { id: string; label: string; hidden: boolean; width: number; height: number; visuals: ReportVisual[] }
export const PBIX_REPORT = definition as { fileName: string; sha256: string; pages: ReportPage[] };
export const REPORT_PAGES = PBIX_REPORT.pages.filter(page => !page.hidden);
export const DEFAULT_PAGE = REPORT_PAGES.find(page => page.label === 'Dashboard')!.id;
export type RecordEntity = 'contacts' | 'deals' | 'meetings' | 'tasks' | 'pipelines' | 'stages' | 'sources' | 'campaigns' | 'users';
export const RECORD_ENTITIES: RecordEntity[] = ['contacts','deals','meetings','tasks','pipelines','stages','sources','campaigns','users'];
export const ENTITY_LABELS: Record<RecordEntity,string> = { contacts:'Leads', deals:'Negociações', meetings:'Reuniões', tasks:'Atividades', pipelines:'Funis', stages:'Etapas', sources:'Origens', campaigns:'Campanhas', users:'Responsáveis' };
export interface BiRecord { id: string; data: Record<string,unknown>; sourceUpdatedAt: string | null }
export interface BiRecordsResponse { records: BiRecord[]; nextCursor: string | null; sourceConfigured: boolean; mappingVersion: number | null; scanned: number }
export interface RecordFilters { start: string; end: string; year: string; month: string; day: string; dateField: string; pipeline: string; stage: string; source: string; campaign: string; owner: string; status: string; search: string }
export const EMPTY_FILTERS: RecordFilters = { start:'',end:'',year:'',month:'',day:'',dateField:'created_at',pipeline:'',stage:'',source:'',campaign:'',owner:'',status:'',search:'' };
export const DATE_FIELDS = ['created_at','closed_at','starts_at','due_date','completed_at'] as const;
export function reportLocation(search: string) {
 const params = new URLSearchParams(search);
 const page = PBIX_REPORT.pages.find(p => p.id === params.get('page'))?.id ?? DEFAULT_PAGE;
 const entity = RECORD_ENTITIES.find(e => e === params.get('entity')) ?? 'deals';
 const filters = { ...EMPTY_FILTERS };
 for (const key of Object.keys(filters) as (keyof RecordFilters)[]) filters[key] = params.get(key) ?? filters[key];
 if (!(DATE_FIELDS as readonly string[]).includes(filters.dateField)) filters.dateField = 'created_at';
 return { page, entity, filters, tab: params.get('tab') === 'records' ? 'records' as const : 'report' as const };
}
export function reportUrl(location: ReturnType<typeof reportLocation>) {
 const params = new URLSearchParams({ page:location.page });
 if (location.tab === 'records') params.set('tab','records');
 if (location.entity !== 'deals') params.set('entity',location.entity);
 for (const key of Object.keys(location.filters) as (keyof RecordFilters)[]) if (location.filters[key] !== EMPTY_FILTERS[key]) params.set(key,location.filters[key]);
 return `/admin/power-bi?${params}`;
}
export function csvCell(value: unknown) {
 let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
 // Planilhas não devem executar fórmulas vindas de campos do CRM.
 if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
 return `"${text.replaceAll('"','""')}"`;
}
export function recordsCsv(records: BiRecord[]) {
 const fields = [...new Set(records.flatMap(row => Object.keys(row.data)))].filter(key => key !== 'id').sort();
 return '\uFEFF' + [['ID RD', ...fields].map(csvCell).join(';'), ...records.map(row => [row.id, ...fields.map(key => row.data[key])].map(csvCell).join(';'))].join('\r\n');
}
