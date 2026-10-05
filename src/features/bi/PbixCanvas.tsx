import { useState } from 'react';
import { BarChart3, Database, Maximize2, X } from 'lucide-react';
import { PBIX_REPORT, type ReportPage, type ReportVisual } from './report-contract';
import { COMMERCIAL_CAPTURE, PBIX_HISTORY, historicalMetricFor, historyStatsForPage } from './pbix-history';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';
import { BiDialog } from './BiDialog';

const cardTypes=new Set(['card','cardVisual','multiRowCard']);
const tableTypes=new Set(['tableEx','pivotTable']);

function Visual({visual,onExpand}:{visual:ReportVisual;onExpand?:()=>void}) {
 const columns=[...new Set(visual.fields.map(field=>field.label))];
 return <section className={styles.panel}>
  <header className={styles.panelHeading}><div><h3>{visual.title}</h3><p>{tableTypes.has(visual.type)?'Detalhamento do relatório':'Análise do relatório'}</p></div>{onExpand&&<button type="button" aria-label={`Ampliar ${visual.title}`} onClick={onExpand}><Maximize2 size={17}/></button>}</header>
  {tableTypes.has(visual.type)?<div className={styles.tableScroll} tabIndex={0} role="region" aria-label={visual.title}><table><thead><tr>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody><tr><td colSpan={Math.max(1,columns.length)}><Database size={22}/><strong>Histórico do PBIX carregado</strong><span>A série deste visual ainda não foi recuperada do arquivo histórico.</span></td></tr></tbody></table></div>:<div className={styles.emptyVisual}><div className={styles.plotGrid} aria-hidden="true"/><div className={styles.emptyVisualContent}><span><BarChart3 size={22}/></span><strong>Série histórica ainda não recuperada</strong><p>O visual permanece no catálogo, mas não é exibido como dado calculado.</p></div></div>}
 </section>;
}

function Kpi({visual,pageLabel}:{visual:ReportVisual;pageLabel:string}) {
 const metric=historicalMetricFor(pageLabel,visual.title);
 return <article className={`${extra.kpiItem} ${metric?extra.kpiLoaded:''}`}><span>{visual.title}</span><strong>{metric?.display ?? '—'}</strong><small>{metric?.note ?? 'série histórica ainda não recuperada'}</small></article>;
}

const percent=(value:number,total:number)=>total?value/total*100:0;
const percentText=(value:number)=>`${value.toFixed(1).replace('.',',')}%`;

function CommercialHistoryCharts() {
 const max=Math.max(...COMMERCIAL_CAPTURE.funnel.map(point=>point.value));
 const rates=[
  {label:'Lead → reunião agendada',value:percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads)},
  {label:'Agendada → realizada',value:percent(COMMERCIAL_CAPTURE.realized,COMMERCIAL_CAPTURE.scheduled)},
  {label:'Realizada → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized)},
  {label:'Lead → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.leads)},
 ];
 return <>
  <section className={extra.analysisSection} aria-labelledby="commercial-history-analysis"><header className={extra.sectionHeading}><div><span>ANÁLISES</span><h3 id="commercial-history-analysis">Visão analítica</h3></div><p>Valores do Comercial recuperados do PBIX, em vez de placeholders.</p></header>
   <div className={extra.organizedGrid}>
    <section className={extra.historyPanel}><header><div><h4>Funil comercial</h4><p>Volume por etapa no recorte histórico</p></div><strong>{COMMERCIAL_CAPTURE.sales} vendas</strong></header><div className={extra.barChart}>{COMMERCIAL_CAPTURE.funnel.map(point=><div className={extra.barRow} key={point.label}><div><span>{point.label}</span><b>{point.value.toLocaleString('pt-BR')}</b></div><div className={extra.barTrack}><i style={{width:`${Math.max(2,point.value/max*100)}%`}}/></div></div>)}</div></section>
    <section className={extra.historyPanel}><header><div><h4>Eficiência do funil</h4><p>Taxas calculadas a partir dos indicadores recuperados</p></div><strong>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))}</strong></header><div className={extra.barChart}>{rates.map(rate=><div className={extra.barRow} key={rate.label}><div><span>{rate.label}</span><b>{percentText(rate.value)}</b></div><div className={extra.barTrack}><i style={{width:`${Math.max(2,rate.value)}%`}}/></div></div>)}</div></section>
   </div>
  </section>

  <section className={extra.analysisSection} aria-labelledby="commercial-type-analysis"><header className={extra.sectionHeading}><div><span>DETALHAMENTO</span><h3 id="commercial-type-analysis">Conversão por tipo de agendamento</h3></div><p>Presencial e Online vieram do detalhamento visível do PBIX; o restante fecha o total geral.</p></header>
   <div className={extra.historyTableWrap}><table className={extra.historyTable}><thead><tr><th>Tipo</th><th>Reuniões agendadas</th><th>Realizadas</th><th>Vendas</th><th>Conversão realizada → venda</th></tr></thead><tbody>{COMMERCIAL_CAPTURE.byType.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.scheduled}</td><td>{row.realized}</td><td>{row.sales}</td><td><div className={extra.inlineRate}><span><i style={{width:`${percent(row.sales,row.realized)}%`}}/></span><b>{percentText(percent(row.sales,row.realized))}</b></div></td></tr>)}</tbody><tfoot><tr><th>Total geral</th><td>{COMMERCIAL_CAPTURE.scheduled}</td><td>{COMMERCIAL_CAPTURE.realized}</td><td>{COMMERCIAL_CAPTURE.sales}</td><td>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))}</td></tr></tfoot></table></div>
   <p className={extra.captureNote}>Recorte Comercial capturado em {COMMERCIAL_CAPTURE.capturedAt}. {COMMERCIAL_CAPTURE.periodLabel}.</p>
  </section>
 </>;
}

export function PbixCanvas({page,collectionLabel,onNavigate}:{page:ReportPage;collectionLabel:string;onNavigate:(id:string)=>void}) {
 void collectionLabel;
 const [expanded,setExpanded]=useState<ReportVisual|null>(null);
 const cards=page.visuals.filter(v=>cardTypes.has(v.type));
 const visuals=page.visuals.filter(v=>!cardTypes.has(v.type)&&v.type!=='slicer');
 const slicers=[...new Set(page.visuals.filter(v=>v.type==='slicer').flatMap(v=>v.fields.map(f=>f.label)))];
 const tables=visuals.filter(v=>tableTypes.has(v.type));
 const charts=visuals.filter(v=>!tableTypes.has(v.type));
 const isCommercial=page.label==='Comercial';
 const resolvedCards=isCommercial?cards.filter(v=>historicalMetricFor(page.label,v.title)):cards.slice(0,6);
 const unresolvedCards=isCommercial?cards.filter(v=>!historicalMetricFor(page.label,v.title)):cards.slice(6);
 const visibleCards=resolvedCards.slice(0,6);
 const additionalCards=resolvedCards.slice(6);
 const primaryCharts=charts.slice(0,4);
 const primaryTables=tables.slice(0,2);
 const secondary=[...charts.slice(4),...tables.slice(2)];
 const stats=historyStatsForPage(page.label);
 const detail=PBIX_REPORT.pages.find(p=>p.label===(page.label==='Comercial'?'Detalhe dos Pipelines':'detalhe venda'));
 return <>
  <section className={extra.snapshotBar} aria-label="Base histórica utilizada">
   <div className={extra.snapshotIdentity}><Database size={18}/><div><span>{PBIX_HISTORY.modeLabel}</span><strong>{PBIX_HISTORY.fileName}</strong><small>Base analisada em {PBIX_HISTORY.capturedLabel} · sem atualização automática</small></div></div>
   <div className={extra.snapshotStats}>{stats.map(stat=><div key={`${stat.label}-${stat.source}`}><strong>{stat.value}</strong><span>{stat.label}</span><small>{stat.source}</small></div>)}</div>
  </section>

  {slicers.length>0&&<details className={extra.compactDetails}><summary>Filtros originais desta página</summary><p>{slicers.join(' · ')}</p></details>}

  {visibleCards.length>0&&<section className={extra.analysisSection} aria-labelledby={`kpis-${page.id}`}><header className={extra.sectionHeading}><div><span>RESUMO</span><h3 id={`kpis-${page.id}`}>Indicadores principais</h3></div><p>{isCommercial?`Valores históricos recuperados do Comercial em ${COMMERCIAL_CAPTURE.capturedAt}.`:'Estrutura preservada do PBIX; cálculos sendo portados sobre o histórico.'}</p></header><div className={extra.kpiRibbon}>{visibleCards.map(visual=><Kpi key={visual.id} visual={visual} pageLabel={page.label}/>)}</div>{additionalCards.length>0&&<details className={extra.moreBlock}><summary>Indicadores adicionais com valor recuperado ({additionalCards.length})</summary><div className={extra.kpiRibbon}>{additionalCards.map(visual=><Kpi key={visual.id} visual={visual} pageLabel={page.label}/>)}</div></details>}</section>}

  {isCommercial?<CommercialHistoryCharts/>:<>
   {primaryCharts.length>0&&<section className={extra.analysisSection} aria-labelledby={`analysis-${page.id}`}><header className={extra.sectionHeading}><div><span>ANÁLISES</span><h3 id={`analysis-${page.id}`}>Visão analítica</h3></div><p>Somente os visuais prioritários ficam abertos; os demais permanecem recolhidos.</p></header><div className={extra.organizedGrid}>{primaryCharts.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}
   {primaryTables.length>0&&<section className={extra.analysisSection} aria-labelledby={`detail-${page.id}`}><header className={extra.sectionHeading}><div><span>DETALHAMENTO</span><h3 id={`detail-${page.id}`}>Tabelas do relatório</h3></div></header><div className={extra.tableStack}>{primaryTables.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}
  </>}

  {isCommercial?(unresolvedCards.length+visuals.length>0&&<details className={extra.secondaryBlock}><summary>Objetos do PBIX ainda sem série histórica recuperada ({unresolvedCards.length+visuals.length})</summary><div className={extra.unresolvedList}>{[...unresolvedCards,...visuals].map(visual=><span key={visual.id}>{visual.title}</span>)}</div></details>):secondary.length>0&&<details className={extra.secondaryBlock}><summary>Outras análises desta página ({secondary.length})</summary><div className={extra.organizedGrid}>{secondary.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></details>}

  {['Dashboard','Comercial','Marketing v2'].includes(page.label)&&detail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(detail.id)}>{page.label==='Comercial'?'Abrir detalhe dos pipelines':'Abrir detalhe de venda'}</button>}
  {page.hidden&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(PBIX_REPORT.pages.find(p=>p.label==='Comercial')!.id)}>Voltar ao Comercial</button>}
  {expanded&&<BiDialog large label={`Visual ampliado: ${expanded.title}`} onClose={()=>setExpanded(null)}><button type="button" className={extra.closeModal} aria-label="Fechar visual ampliado" onClick={()=>setExpanded(null)}><X size={20}/></button><Visual visual={expanded}/></BiDialog>}
 </>;
}
