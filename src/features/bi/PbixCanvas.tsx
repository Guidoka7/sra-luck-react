import { PBIX_REPORT, type ReportPage } from './report-contract';
import { ModernBiPage, detailPageId } from './ModernBiPages';
import extra from './PbixWorkspace.module.css';

export function PbixCanvas({page,collectionLabel,onNavigate}:{page:ReportPage;collectionLabel:string;onNavigate:(id:string)=>void}) {
 void collectionLabel;
 const pipelineDetail=detailPageId('pipeline');
 const saleDetail=detailPageId('sale');
 const commercial=PBIX_REPORT.pages.find(item=>item.label==='Comercial');
 return <>
  <ModernBiPage page={page} onNavigate={onNavigate}/>
  {page.label==='Comercial'&&pipelineDetail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(pipelineDetail)}>Abrir detalhe dos pipelines</button>}
  {['Dashboard','Marketing v2','Marketing'].includes(page.label)&&saleDetail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(saleDetail)}>Abrir detalhe de venda</button>}
  {page.hidden&&commercial&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(commercial.id)}>Voltar ao Comercial</button>}
 </>;
}
