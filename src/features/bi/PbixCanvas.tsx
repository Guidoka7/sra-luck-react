import { useState } from 'react';
import { BarChart3, Database, Maximize2, X } from 'lucide-react';
import { PBIX_REPORT, type ReportPage, type ReportVisual } from './report-contract';
import { PBIX_HISTORY, historyStatsForPage } from './pbix-history';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';
import { BiDialog } from './BiDialog';

const cardTypes=new Set(['card','cardVisual','multiRowCard']);
const tableTypes=new Set(['tableEx','pivotTable']);

function Visual({visual,onExpand}:{visual:ReportVisual;onExpand?:()=>void}) {
 const columns=[...new Set(visual.fields.map(field=>field.label))];
 return <section className={styles.panel}>
  <header className={styles.panelHeading}><div><h3>{visual.title}</h3><p>{tableTypes.has(visual.type)?'Detalhamento do relatório':'Análise do relatório'}</p></div>{onExpand&&<button type="button" aria-label={`Ampliar ${visual.title}`} onClick={onExpand}><Maximize2 size={17}/></button>}</header>
  {tableTypes.has(visual.type)?<div className={styles.tableScroll} tabIndex={0} role="region" aria-label={visual.title}><table><thead><tr>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody><tr><td colSpan={Math.max(1,columns.length)}><Database size={22}/><strong>Histórico do PBIX carregado</strong><span>A consulta deste visual ainda precisa ser reproduzida sobre o snapshot histórico.</span></td></tr></tbody></table></div>:<div className={styles.emptyVisual}><div className={styles.plotGrid} aria-hidden="true"/><div className={styles.emptyVisualContent}><span><BarChart3 size={22}/></span><strong>Medida em reprodução</strong><p>O histórico está disponível; falta portar a regra DAX específica deste visual.</p></div></div>}
 </section>;
}

function Kpi({visual}:{visual:ReportVisual}) {
 return <article className={extra.kpiItem}><span>{visual.title}</span><strong>—</strong><small>medida DAX em reprodução</small></article>;
}

export function PbixCanvas({page,collectionLabel,onNavigate}:{page:ReportPage;collectionLabel:string;onNavigate:(id:string)=>void}) {
 void collectionLabel;
 const [expanded,setExpanded]=useState<ReportVisual|null>(null);
 const cards=page.visuals.filter(v=>cardTypes.has(v.type));
 const visuals=page.visuals.filter(v=>!cardTypes.has(v.type)&&v.type!=='slicer');
 const slicers=[...new Set(page.visuals.filter(v=>v.type==='slicer').flatMap(v=>v.fields.map(f=>f.label)))];
 const tables=visuals.filter(v=>tableTypes.has(v.type));
 const charts=visuals.filter(v=>!tableTypes.has(v.type));
 const primaryCharts=charts.slice(0,4);
 const primaryTables=tables.slice(0,2);
 const secondary=[...charts.slice(4),...tables.slice(2)];
 const visibleCards=cards.slice(0,6);
 const additionalCards=cards.slice(6);
 const stats=historyStatsForPage(page.label);
 const detail=PBIX_REPORT.pages.find(p=>p.label===(page.label==='Comercial'?'Detalhe dos Pipelines':'detalhe venda'));
 return <>
  <section className={extra.snapshotBar} aria-label="Base histórica utilizada">
   <div className={extra.snapshotIdentity}><Database size={18}/><div><span>{PBIX_HISTORY.modeLabel}</span><strong>{PBIX_HISTORY.fileName}</strong><small>Base analisada em {PBIX_HISTORY.capturedLabel} · sem atualização automática</small></div></div>
   <div className={extra.snapshotStats}>{stats.map(stat=><div key={`${stat.label}-${stat.source}`}><strong>{stat.value}</strong><span>{stat.label}</span><small>{stat.source}</small></div>)}</div>
  </section>

  {slicers.length>0&&<details className={extra.compactDetails}><summary>Filtros originais desta página</summary><p>{slicers.join(' · ')}</p></details>}

  {visibleCards.length>0&&<section className={extra.analysisSection} aria-labelledby={`kpis-${page.id}`}><header className={extra.sectionHeading}><div><span>RESUMO</span><h3 id={`kpis-${page.id}`}>Indicadores principais</h3></div><p>Estrutura preservada do PBIX; cálculos sendo portados sobre o histórico.</p></header><div className={extra.kpiRibbon}>{visibleCards.map(visual=><Kpi key={visual.id} visual={visual}/>)}</div>{additionalCards.length>0&&<details className={extra.moreBlock}><summary>Indicadores adicionais ({additionalCards.length})</summary><div className={extra.kpiRibbon}>{additionalCards.map(visual=><Kpi key={visual.id} visual={visual}/>)}</div></details>}</section>}

  {primaryCharts.length>0&&<section className={extra.analysisSection} aria-labelledby={`analysis-${page.id}`}><header className={extra.sectionHeading}><div><span>ANÁLISES</span><h3 id={`analysis-${page.id}`}>Visão analítica</h3></div><p>Somente os visuais prioritários ficam abertos; os demais permanecem recolhidos.</p></header><div className={extra.organizedGrid}>{primaryCharts.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}

  {primaryTables.length>0&&<section className={extra.analysisSection} aria-labelledby={`detail-${page.id}`}><header className={extra.sectionHeading}><div><span>DETALHAMENTO</span><h3 id={`detail-${page.id}`}>Tabelas do relatório</h3></div></header><div className={extra.tableStack}>{primaryTables.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}

  {secondary.length>0&&<details className={extra.secondaryBlock}><summary>Outras análises desta página ({secondary.length})</summary><div className={extra.organizedGrid}>{secondary.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></details>}

  {['Dashboard','Comercial','Marketing v2'].includes(page.label)&&detail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(detail.id)}>{page.label==='Comercial'?'Abrir detalhe dos pipelines':'Abrir detalhe de venda'}</button>}
  {page.hidden&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(PBIX_REPORT.pages.find(p=>p.label==='Comercial')!.id)}>Voltar ao Comercial</button>}
  {expanded&&<BiDialog large label={`Visual ampliado: ${expanded.title}`} onClose={()=>setExpanded(null)}><button type="button" className={extra.closeModal} aria-label="Fechar visual ampliado" onClick={()=>setExpanded(null)}><X size={20}/></button><Visual visual={expanded}/></BiDialog>}
 </>;
}
