import { useState } from 'react';
import { BarChart3, Database, Info, Maximize2, X } from 'lucide-react';
import { PBIX_REPORT, type ReportPage, type ReportVisual } from './report-contract';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';
import { BiDialog } from './BiDialog';

const cardTypes=new Set(['card','cardVisual','multiRowCard']);
const tableTypes=new Set(['tableEx','pivotTable']);
function Visual({visual,onExpand}:{visual:ReportVisual;onExpand?:()=>void}) {
 const columns=[...new Set(visual.fields.map(field=>field.label))];
 return <section className={styles.panel}>
  <header className={styles.panelHeading}><div><h3>{visual.title}</h3><p>{tableTypes.has(visual.type)?'Detalhamento do relatório':'Análise do relatório'}</p></div>{onExpand&&<button type="button" aria-label={`Ampliar ${visual.title}`} onClick={onExpand}><Maximize2 size={17}/></button>}</header>
  {tableTypes.has(visual.type)?<div className={styles.tableScroll} tabIndex={0} role="region" aria-label={visual.title}><table><thead><tr>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody><tr><td colSpan={Math.max(1,columns.length)}><Database size={22}/><strong>Aguardando dados e cálculo homologado</strong><span>A tabela será preenchida pela fonte correspondente a este relatório.</span></td></tr></tbody></table></div>:<div className={styles.emptyVisual}><div className={styles.plotGrid} aria-hidden="true"/><div className={styles.emptyVisualContent}><span><BarChart3 size={22}/></span><strong>Indicador ainda indisponível</strong><p>Sem resultados homologados para esta análise.</p></div></div>}
 </section>;
}
export function PbixCanvas({page,collectionLabel,onNavigate}:{page:ReportPage;collectionLabel:string;onNavigate:(id:string)=>void}) {
 const [expanded,setExpanded]=useState<ReportVisual|null>(null);
 const cards=page.visuals.filter(v=>cardTypes.has(v.type));const visuals=page.visuals.filter(v=>!cardTypes.has(v.type)&&v.type!=='slicer');
 const slicers=[...new Set(page.visuals.filter(v=>v.type==='slicer').flatMap(v=>v.fields.map(f=>f.label)))];
 const detail=PBIX_REPORT.pages.find(p=>p.label===(page.label==='Comercial'?'Detalhe dos Pipelines':'detalhe venda'));
 return <>
  <div className={styles.notice}><Info size={17}/><p><strong>{collectionLabel}.</strong> As análises abaixo preservam os indicadores do PBIX. Seus resultados dependem das fontes e da validação dos cálculos.</p><span>INDICADORES NÃO HOMOLOGADOS</span></div>
  {page.label==='Financeiro'&&<p className={extra.dependencyNotice}>Este relatório depende das fontes financeiras do PBIX. Os registros do CRM não substituem recebimentos, parcelas, despesas ou cobranças.</p>}
  {page.label==='Marketing v2'&&<p className={extra.dependencyNotice}>Investimento, CPL e retorno dependem dos dados de custos publicitários. A coleta do CRM, isoladamente, não fornece esses valores.</p>}
  {page.label==='Produtividade'&&<p className={extra.dependencyNotice}>Tempos de espera e atendimento dependem dos eventos da fonte de atendimento do PBIX.</p>}
  {slicers.length>0&&<details className={styles.dictionary}><summary>Recortes do relatório original</summary><p>{slicers.join(' · ')}</p><p>Os filtros dos registros do CRM ficam no painel Filtros. Recortes de outras fontes aguardam a integração correspondente.</p></details>}
  <div className={styles.indicators}>{cards.map(visual=><article key={visual.id}><div><span>{visual.title}</span><BarChart3 size={17}/></div><strong aria-label="Indicador indisponível">—</strong><small>Sem cálculo homologado</small></article>)}</div>
  <div className={styles.visualGrid}>{visuals.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div>
  {['Dashboard','Comercial','Marketing v2'].includes(page.label)&&detail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(detail.id)}>{page.label==='Comercial'?'Abrir detalhe dos pipelines':'Abrir detalhe de venda'}</button>}
  {page.hidden&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(PBIX_REPORT.pages.find(p=>p.label==='Comercial')!.id)}>Voltar ao Comercial</button>}
  {expanded&&<BiDialog large label={`Visual ampliado: ${expanded.title}`} onClose={()=>setExpanded(null)}><button type="button" className={extra.closeModal} aria-label="Fechar visual ampliado" onClick={()=>setExpanded(null)}><X size={20}/></button><Visual visual={expanded}/></BiDialog>}
 </>;
}
