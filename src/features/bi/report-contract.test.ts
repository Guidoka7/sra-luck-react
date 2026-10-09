import {describe,expect,it} from 'vitest';
import {EMPTY_FILTERS,REPORT_PAGES,reportLocation,reportUrl,csvCell,recordsCsv} from './report-contract';
describe('relatório do PBIX e exportação',()=>{
 it('mantém as seis páginas principais na ordem do arquivo e esconde os detalhes do menu principal',()=>{expect(REPORT_PAGES.map(page=>page.label)).toEqual(['Dashboard','Comercial','Financeiro','Marketing v2','Agenda','Produtividade']);});
 it('URL conserva recortes, entidade e página após recarregar ou voltar no histórico',()=>{const location={...reportLocation(''),entity:'meetings' as const,tab:'records' as const,filters:{...EMPTY_FILTERS,start:'2026-10-01',end:'2026-10-05',source:'rd-source',search:'João & Maria',dateField:'starts_at'}};expect(reportLocation(reportUrl(location).split('?')[1])).toEqual(location);});
 it('exportação escapa fórmula, separador, aspas e múltiplas linhas do CRM',()=>{expect(csvCell('=HYPERLINK("bad")')).toBe('"\'=HYPERLINK(""bad"")"');const csv=recordsCsv([{id:'a',data:{name:'João; "A"\nB'},sourceUpdatedAt:null}]);expect(csv).toContain('"João; ""A""\nB"');expect(csv.startsWith('\uFEFF')).toBe(true);});
});
