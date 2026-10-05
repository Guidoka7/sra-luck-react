import { useState, type CSSProperties } from 'react';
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

function RadialMetric({label,value,caption}:{label:string;value:number;caption:string}) {
 const clamped=Math.max(0,Math.min(100,value));
 return <article className={extra.radialMetric}>
  <div className={extra.radialRing} style={{'--rate':`${clamped*3.6}deg`} as CSSProperties}><div><strong>{percentText(value)}</strong><span>{caption}</span></div></div>
  <h5>{label}</h5>
 </article>;
}

function CommercialHistoryCharts() {
 const max=Math.max(...COMMERCIAL_CAPTURE.funnel.map(point=>point.value));
 const rates=[
  {label:'Lead → agendamento',value:percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads),caption:'qualificação'},
  {label:'Agendamento → comparecimento',value:percent(COMMERCIAL_CAPTURE.realized,COMMERCIAL_CAPTURE.scheduled),caption:'presença'},
  {label:'Reunião → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized),caption:'fechamento'},
  {label:'Lead → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.leads),caption:'conversão total'},
 ];
 const typeRows=COMMERCIAL_CAPTURE.byType;
 return <>
  <section className={extra.analysisSection} aria-labelledby="commercial-history-analysis">
   <header className={extra.sectionHeading}><div><span>ANÁLISES</span><h3 id="commercial-history-analysis">Jornada comercial</h3></div><p>Visualização redesenhada sobre os valores históricos já recuperados do PBIX.</p></header>
   <div className={extra.signatureGrid}>
    <section className={`${extra.signaturePanel} ${extra.funnelPanel}`}>
     <header className={extra.signatureHeader}><div><span>01</span><div><h4>Funil de aquisição</h4><p>Redução de volume entre cada etapa</p></div></div><strong>{COMMERCIAL_CAPTURE.sales} vendas</strong></header>
     <div className={extra.funnelVisual}>
      {COMMERCIAL_CAPTURE.funnel.map((point,index)=>{
       const previous=index===0?null:COMMERCIAL_CAPTURE.funnel[index-1];
       const conversion=previous?percent(point.value,previous.value):100;
       return <div className={extra.funnelStepWrap} key={point.label}>
        {previous&&<div className={extra.funnelConversion}><span>{percentText(conversion)}</span><i/></div>}
        <div className={extra.funnelStep} style={{width:`${Math.max(34,point.value/max*100)}%`}}>
         <span>{point.label}</span><strong>{point.value.toLocaleString('pt-BR')}</strong><small>{index===0?'base de entrada':`${percentText(point.value/COMMERCIAL_CAPTURE.leads*100)} dos leads`}</small>
        </div>
       </div>;
      })}
     </div>
    </section>

    <section className={`${extra.signaturePanel} ${extra.radialPanel}`}>
     <header className={extra.signatureHeader}><div><span>02</span><div><h4>Eficiência da jornada</h4><p>Taxas críticas do processo comercial</p></div></div><strong>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))}</strong></header>
     <div className={extra.radialGrid}>{rates.map(rate=><RadialMetric key={rate.label} {...rate}/>)}</div>
     <div className={extra.radialInsight}><span>Maior retenção</span><strong>{percentText(Math.max(...rates.map(rate=>rate.value)))}</strong><small>Lead → agendamento</small></div>
    </section>
   </div>
  </section>

  <section className={extra.analysisSection} aria-labelledby="commercial-type-analysis">
   <header className={extra.sectionHeading}><div><span>DETALHAMENTO</span><h3 id="commercial-type-analysis">Performance por modalidade</h3></div><p>Comparação visual de agendamento, comparecimento e fechamento.</p></header>
   <div className={extra.modeComparison}>
    {typeRows.map((row,index)=>{
     const showAccent=row.label==='Presencial'||row.label==='Online';
     const attendance=percent(row.realized,row.scheduled);
     const closing=percent(row.sales,row.realized);
     return <article className={`${extra.modeCard} ${showAccent?extra.modeCardPrimary:extra.modeCardMuted}`} key={row.label}>
      <header><div><span>{String(index+1).padStart(2,'0')}</span><h4>{row.label}</h4></div><strong>{percentText(closing)}</strong></header>
      <div className={extra.modeFlow}>
       <div><span>Agendadas</span><strong>{row.scheduled}</strong></div><i/><div><span>Realizadas</span><strong>{row.realized}</strong></div><i/><div><span>Vendas</span><strong>{row.sales}</strong></div>
      </div>
      <div className={extra.modeBars}>
       <div><span>Comparecimento</span><b>{percentText(attendance)}</b><i><em style={{width:`${attendance}%`}}/></i></div>
       <div><span>Fechamento</span><b>{percentText(closing)}</b><i><em style={{width:`${closing}%`}}/></i></div>
      </div>
     </article>;
    })}
   </div>
   <div className={extra.commercialSummaryStrip}>
    <div><span>Conversão reunião → venda</span><strong>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))}</strong></div>
    <div><span>Valor vendido</span><strong>R$ {COMMERCIAL_CAPTURE.salesValue.toLocaleString('pt-BR')}</strong></div>
    <div><span>Ticket médio</span><strong>R$ {(COMMERCIAL_CAPTURE.salesValue/COMMERCIAL_CAPTURE.sales).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
   </div>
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
