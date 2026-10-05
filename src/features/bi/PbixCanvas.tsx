import { useState } from 'react';
import { BarChart3, Database, Maximize2, X } from 'lucide-react';
import { PBIX_REPORT, type ReportPage, type ReportVisual } from './report-contract';
import { COMMERCIAL_CAPTURE, PBIX_HISTORY, historicalMetricFor, historyStatsForPage } from './pbix-history';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';
import commercial from './CommercialPbix.module.css';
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
const money=(value:number)=>`R$ ${value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;

function SectionHeader({eyebrow,title,description,right}:{eyebrow:string;title:string;description:string;right?:string}) {
 return <header className={commercial.sectionHeader}><div><span>{eyebrow}</span><h3>{title}</h3><p>{description}</p></div>{right&&<strong>{right}</strong>}</header>;
}

function CommercialPbixLayout() {
 const presencial=COMMERCIAL_CAPTURE.byType.find(row=>row.label==='Presencial')!;
 const online=COMMERCIAL_CAPTURE.byType.find(row=>row.label==='Online')!;
 const outros=COMMERCIAL_CAPTURE.byType.find(row=>row.label.startsWith('Outros'))!;
 const meetingRows=[presencial,online,outros];
 const meetingMax=Math.max(...meetingRows.map(row=>row.realized));
 const conversion=percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized);
 const attendance=percent(COMMERCIAL_CAPTURE.realized,COMMERCIAL_CAPTURE.scheduled);
 const ticket=COMMERCIAL_CAPTURE.salesValue/COMMERCIAL_CAPTURE.sales;
 const filters=['Dia','Mês','Ano','Data','Responsável','Pipeline','SDR1','Atendente do Chat','Tempo de Espera e Atendimento'];
 const matrix=[
  {label:'Presencial',scheduled:presencial.scheduled,realized:presencial.realized,sales:presencial.sales,conversion:percent(presencial.sales,presencial.realized),share:percent(presencial.sales,COMMERCIAL_CAPTURE.sales)},
  {label:'Total',scheduled:COMMERCIAL_CAPTURE.scheduled,realized:COMMERCIAL_CAPTURE.realized,sales:COMMERCIAL_CAPTURE.sales,conversion,share:100},
  {label:'Online',scheduled:online.scheduled,realized:online.realized,sales:online.sales,conversion:percent(online.sales,online.realized),share:percent(online.sales,COMMERCIAL_CAPTURE.sales)},
 ];
 return <div className={commercial.layout}>
  <aside className={commercial.filterRail} aria-label="Filtros originais do PBIX"><span>FILTROS DO PBIX</span>{filters.map(filter=><div key={filter} className={commercial.filterItem}><strong>{filter}</strong><small>snapshot histórico</small></div>)}</aside>
  <div className={commercial.content}>
   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="COMERCIAL" title="Conversão por Reunião" description="Mesma hierarquia do topo da página Comercial do PBIX." right={`${COMMERCIAL_CAPTURE.sales} vendas`}/>
    <div className={commercial.topGrid}>
     <div className={commercial.meetingChart}>
      <div className={commercial.meetingChartLegend}><span><i/>Reuniões realizadas</span><span><i/>Vendas</span></div>
      <div className={commercial.meetingRows}>{meetingRows.map(row=><div className={commercial.meetingRow} key={row.label}><span>{row.label}</span><div className={commercial.meetingBars}><i style={{width:`${Math.max(4,row.realized/meetingMax*100)}%`}}/><i style={{width:`${Math.max(2,row.sales/meetingMax*100)}%`}}/></div><b>{row.realized} / {row.sales}</b></div>)}</div>
     </div>
     <div>
      <div className={commercial.kpiGrid}>
       <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Leads</span><strong>{COMMERCIAL_CAPTURE.leads}</strong><small>Entradas no RD Marketing</small></article>
       <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Leads Qualificados (Reunião Agendada)</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong><small>{percentText(percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads))} dos leads</small></article>
       <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Oportunidade (Reunião Realizada)</span><strong>{COMMERCIAL_CAPTURE.realized}</strong><small>{percentText(attendance)} das agendadas</small></article>
       <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Quantidade de Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong><small>{percentText(conversion)} das realizadas</small></article>
       <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Valor Venda</span><strong>{money(COMMERCIAL_CAPTURE.salesValue)}</strong><small>ticket {money(ticket)}</small></article>
      </div>
      <div className={commercial.miniKpis}><div><span>Presencial</span><strong>{presencial.sales} vendas</strong></div><div><span>Online</span><strong>{online.sales} vendas</strong></div><div><span>Contrato Online (7 dias) - Em Aberto</span><strong className={commercial.unavailable}>—</strong></div></div>
     </div>
    </div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="CONVERSÃO" title="Conversão por Vendedor" description="O PBIX posiciona esta tabela logo abaixo do bloco principal. O detalhamento individual por vendedor não ficou no recorte recuperado." right={percentText(conversion)}/>
    <div className={commercial.tableWrap}><table className={commercial.table}><thead><tr><th>Responsável</th><th>Oportunidade (Reunião Realizada)</th><th>Quantidade de Vendas</th><th>% Conversão</th></tr></thead><tbody><tr><th>Total do recorte</th><td>{COMMERCIAL_CAPTURE.realized}</td><td>{COMMERCIAL_CAPTURE.sales}</td><td>{percentText(conversion)}</td></tr></tbody></table></div>
   </section>

   <section className={commercial.sectionGap}>
    <div className={commercial.split2}>
     <article className={commercial.channelCard}><div className={commercial.channelHead}><h4>Conversão por Vendedor - Online</h4><strong>{percentText(percent(online.sales,online.realized))}</strong></div><div className={commercial.channelStats}><div><span>Reuniões realizadas</span><strong>{online.realized}</strong></div><div><span>Vendas</span><strong>{online.sales}</strong></div><div><span>% Conversão</span><strong>{percentText(percent(online.sales,online.realized))}</strong></div></div></article>
     <article className={commercial.channelCard}><div className={commercial.channelHead}><h4>Conversão por Vendedor - Presencial</h4><strong>{percentText(percent(presencial.sales,presencial.realized))}</strong></div><div className={commercial.channelStats}><div><span>Reuniões realizadas</span><strong>{presencial.realized}</strong></div><div><span>Vendas</span><strong>{presencial.sales}</strong></div><div><span>% Conversão</span><strong>{percentText(percent(presencial.sales,presencial.realized))}</strong></div></div></article>
    </div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="VENDAS" title="Evolução de Vendas" description="No PBIX este bloco combina quantidade de vendas e Valor Venda por data e tipo de agendamento."/>
    <div className={commercial.salesOverview}><div><span>Quantidade de Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong></div><div><span>Valor Venda</span><strong>{money(COMMERCIAL_CAPTURE.salesValue)}</strong></div><div><span>Ticket Médio</span><strong>{money(ticket)}</strong></div><div><span>Presencial / Online</span><strong>{presencial.sales} / {online.sales}</strong></div></div>
    <div className={commercial.placeholder}>A série diária do gráfico original ainda não foi recuperada; os totais acima são os valores reais já extraídos do PBIX.</div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="DETALHAMENTO" title="Detalhamento de vendas" description="Nome, vendedor atribuído, data de fechamento, tipo de agendamento, valor da venda, origem e influencer — na mesma posição lógica do PBIX."/>
    <div className={commercial.tableWrap}><table className={commercial.table}><thead><tr><th>Nome</th><th>Vendedor Atribuído</th><th>Data de fechamento</th><th>Tipo de agendamento</th><th>Valor da venda</th><th>Origem</th><th>Influencer</th></tr></thead><tbody><tr><td colSpan={7}>9 vendas no recorte · o detalhamento linha a linha não ficou disponível na extração usada pelo protótipo.</td></tr></tbody></table></div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="NUTRIÇÃO" title="Nutrição do Lead" description="Bloco preservado antes dos motivos de perda, como na página original."/>
    <div className={commercial.nutritionGrid}>
     <div className={commercial.nutritionSummary}><div><span>Reuniões Agendadas</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong></div><div><span>Compareceu</span><strong>{COMMERCIAL_CAPTURE.realized}</strong></div><div><span>% Comparecimento</span><strong>{percentText(attendance)}</strong></div></div>
     <div className={commercial.lossBox}><strong>Sem realização comprovada no recorte: {COMMERCIAL_CAPTURE.scheduled-COMMERCIAL_CAPTURE.realized}</strong><span>Não rotulado como “No-Show”, porque a distribuição exata da medida Não Compareceu não foi recuperada.</span></div>
    </div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="PERDAS" title="Motivos de Perda das Reuniões Realizadas" description="Tabela por vendedor e gráfico de motivo de perda aparecem juntos no PBIX."/>
    <div className={commercial.placeholder}>A distribuição por motivo de perda não foi recuperada do snapshot disponível; o bloco permanece na posição correta sem inventar percentuais.</div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="PRÉ-VENDAS" title="TOTAL - PRÉ VENDAS" description="A página original segue com pipeline/etapa e indicadores de atendimento antes da performance dos SDRs."/>
    <div className={commercial.preSalesGrid}>
     <div className={commercial.preSalesBox}><header>Total comercial recuperado</header><div className={commercial.channelStats}><div><span>Leads</span><strong>{COMMERCIAL_CAPTURE.leads}</strong></div><div><span>Agendadas</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong></div><div><span>Realizadas</span><strong>{COMMERCIAL_CAPTURE.realized}</strong></div><div><span>Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong></div></div></div>
     <div className={commercial.preSalesBox}><header>Atendimentos / TME</header><div className={commercial.placeholder}>Atendimentos Iniciados e TME Médio Minutos fazem parte do PBIX, mas os valores dessas séries ainda não foram recuperados.</div></div>
    </div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="SDR" title="PRÉ - VENDAS - PERFORMANCE DOS SDR 1" description="Leads, reunião agendada, reunião realizada, vendas e conversão — mesma sequência da tabela original." right={percentText(conversion)}/>
    <div className={commercial.tableWrap}><table className={commercial.table}><thead><tr><th>SDR</th><th>Leads</th><th>Reunião Agendada</th><th>% Reunião Agendada</th><th>Reunião Realizada</th><th>% Reunião Realizada</th><th>Vendas</th><th>% Vendas</th></tr></thead><tbody><tr><th>Total do recorte</th><td>{COMMERCIAL_CAPTURE.leads}</td><td>{COMMERCIAL_CAPTURE.scheduled}</td><td>{percentText(percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads))}</td><td>{COMMERCIAL_CAPTURE.realized}</td><td>{percentText(attendance)}</td><td>{COMMERCIAL_CAPTURE.sales}</td><td>{percentText(conversion)}</td></tr></tbody></table></div>
    <div className={commercial.sourceNote}>As linhas individuais por SDR não ficaram disponíveis no recorte histórico usado pelo protótipo; o total é real e o lugar da tabela foi preservado.</div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="RESUMO FINAL" title="Online × Total × Presencial" description="O PBIX encerra a página com os cards comparativos de reunião agendada, realizada, conversão, vendas e participação."/>
    <div className={commercial.bottomMatrix}>{matrix.map(col=><article className={commercial.matrixColumn} key={col.label}><header>{col.label}</header><div><span>Reuniões agendadas</span><b>{col.scheduled}</b></div><div><span>Reuniões realizadas</span><b>{col.realized}</b></div><div><span>Conversão realizada → venda</span><b>{percentText(col.conversion)}</b></div><div><span>Vendas</span><b>{col.sales}</b></div><div><span>Share das vendas</span><b>{percentText(col.share)}</b></div></article>)}</div>
    <div className={commercial.sourceNote}>Recorte Comercial capturado em {COMMERCIAL_CAPTURE.capturedAt}. {COMMERCIAL_CAPTURE.periodLabel}.</div>
   </section>
  </div>
 </div>;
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
 const visibleCards=cards.slice(0,6);
 const additionalCards=cards.slice(6);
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

  {isCommercial?<CommercialPbixLayout/>:<>
   {slicers.length>0&&<details className={extra.compactDetails}><summary>Filtros originais desta página</summary><p>{slicers.join(' · ')}</p></details>}
   {visibleCards.length>0&&<section className={extra.analysisSection} aria-labelledby={`kpis-${page.id}`}><header className={extra.sectionHeading}><div><span>RESUMO</span><h3 id={`kpis-${page.id}`}>Indicadores principais</h3></div><p>Estrutura preservada do PBIX; cálculos sendo portados sobre o histórico.</p></header><div className={extra.kpiRibbon}>{visibleCards.map(visual=><Kpi key={visual.id} visual={visual} pageLabel={page.label}/>)}</div>{additionalCards.length>0&&<details className={extra.moreBlock}><summary>Indicadores adicionais ({additionalCards.length})</summary><div className={extra.kpiRibbon}>{additionalCards.map(visual=><Kpi key={visual.id} visual={visual} pageLabel={page.label}/>)}</div></details>}</section>}
   {primaryCharts.length>0&&<section className={extra.analysisSection} aria-labelledby={`analysis-${page.id}`}><header className={extra.sectionHeading}><div><span>ANÁLISES</span><h3 id={`analysis-${page.id}`}>Visão analítica</h3></div></header><div className={extra.organizedGrid}>{primaryCharts.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}
   {primaryTables.length>0&&<section className={extra.analysisSection} aria-labelledby={`detail-${page.id}`}><header className={extra.sectionHeading}><div><span>DETALHAMENTO</span><h3 id={`detail-${page.id}`}>Tabelas do relatório</h3></div></header><div className={extra.tableStack}>{primaryTables.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></section>}
   {secondary.length>0&&<details className={extra.secondaryBlock}><summary>Outras análises desta página ({secondary.length})</summary><div className={extra.organizedGrid}>{secondary.map(visual=><Visual key={visual.id} visual={visual} onExpand={()=>setExpanded(visual)}/>)}</div></details>}
  </>}

  {['Dashboard','Comercial','Marketing v2'].includes(page.label)&&detail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(detail.id)}>{page.label==='Comercial'?'Abrir detalhe dos pipelines':'Abrir detalhe de venda'}</button>}
  {page.hidden&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(PBIX_REPORT.pages.find(p=>p.label==='Comercial')!.id)}>Voltar ao Comercial</button>}
  {expanded&&<BiDialog large label={`Visual ampliado: ${expanded.title}`} onClose={()=>setExpanded(null)}><button type="button" className={extra.closeModal} aria-label="Fechar visual ampliado" onClick={()=>setExpanded(null)}><X size={20}/></button><Visual visual={expanded}/></BiDialog>}
 </>;
}
