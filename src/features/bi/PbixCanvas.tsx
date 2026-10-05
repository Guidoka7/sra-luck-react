import { type CSSProperties } from 'react';
import { Database } from 'lucide-react';
import { PBIX_REPORT, type ReportPage, type ReportVisual } from './report-contract';
import { COMMERCIAL_CAPTURE, PBIX_HISTORY, historicalMetricFor, historyStatsForPage } from './pbix-history';
import { PBIX_SDR_ROSTER, SDR_QUALITY_CAPTURE, SELLER_AUXILIARY_CAPTURE } from './pbix-role-breakdowns';
import extra from './PbixWorkspace.module.css';
import commercial from './CommercialPbix.module.css';
import insights from './CommercialInsights.module.css';
import original from './PbixOriginalPage.module.css';

const cardTypes=new Set(['card','cardVisual','multiRowCard']);
const tableTypes=new Set(['tableEx','pivotTable']);
const percent=(value:number,total:number)=>total?value/total*100:0;
const percentText=(value:number)=>`${value.toFixed(1).replace('.',',')}%`;
const money=(value:number)=>`R$ ${value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;

function SectionHeader({eyebrow,title,description,right}:{eyebrow:string;title:string;description:string;right?:string}) {
 return <header className={commercial.sectionHeader}><div><span>{eyebrow}</span><h3>{title}</h3><p>{description}</p></div>{right&&<strong>{right}</strong>}</header>;
}

function RadialMetric({label,value,caption}:{label:string;value:number;caption:string}) {
 const clamped=Math.max(0,Math.min(100,value));
 return <article className={extra.radialMetric}>
  <div className={extra.radialRing} style={{'--rate':`${clamped*3.6}deg`} as CSSProperties}><div><strong>{percentText(value)}</strong><span>{caption}</span></div></div>
  <h5>{label}</h5>
 </article>;
}

function PremiumCommercialAnalysis() {
 const max=Math.max(...COMMERCIAL_CAPTURE.funnel.map(point=>point.value));
 const rates=[
  {label:'Lead → agendamento',value:percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads),caption:'qualificação'},
  {label:'Agendamento → comparecimento',value:percent(COMMERCIAL_CAPTURE.realized,COMMERCIAL_CAPTURE.scheduled),caption:'presença'},
  {label:'Reunião → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized),caption:'fechamento'},
  {label:'Lead → venda',value:percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.leads),caption:'conversão total'},
 ];
 return <div className={insights.premiumTop}>
  <div className={extra.signatureGrid}>
   <section className={`${extra.signaturePanel} ${extra.funnelPanel}`}>
    <header className={extra.signatureHeader}><div><span>01</span><div><h4>Funil comercial</h4><p>Volume e retenção entre as etapas do PBIX</p></div></div><strong>{COMMERCIAL_CAPTURE.sales} vendas</strong></header>
    <div className={extra.funnelVisual}>{COMMERCIAL_CAPTURE.funnel.map((point,index)=>{
     const previous=index===0?null:COMMERCIAL_CAPTURE.funnel[index-1];
     const conversion=previous?percent(point.value,previous.value):100;
     return <div className={extra.funnelStepWrap} key={point.label}>
      {previous&&<div className={extra.funnelConversion}><span>{percentText(conversion)}</span><i/></div>}
      <div className={extra.funnelStep} style={{width:`${Math.max(34,point.value/max*100)}%`}}><span>{point.label}</span><strong>{point.value.toLocaleString('pt-BR')}</strong><small>{index===0?'base de entrada':`${percentText(percent(point.value,COMMERCIAL_CAPTURE.leads))} dos leads`}</small></div>
     </div>;
    })}</div>
   </section>
   <section className={`${extra.signaturePanel} ${extra.radialPanel}`}>
    <header className={extra.signatureHeader}><div><span>02</span><div><h4>Eficiência do funil</h4><p>Taxas críticas sem perder a leitura rápida</p></div></div><strong>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))}</strong></header>
    <div className={extra.radialGrid}>{rates.map(rate=><RadialMetric key={rate.label} {...rate}/>)}</div>
    <div className={extra.radialInsight}><span>Maior retenção</span><strong>{percentText(Math.max(...rates.map(rate=>rate.value)))}</strong><small>Lead → agendamento</small></div>
   </section>
  </div>
 </div>;
}

function SellerBreakdown() {
 const max=Math.max(...SELLER_AUXILIARY_CAPTURE.sellers.map(row=>row.negotiations));
 return <div className={insights.section}>
  <div className={insights.roleGrid}>
   <section className={insights.leaderboard}>
    <header className={insights.leaderboardHeader}><div><span>Vendedoras / responsáveis</span><strong>Visão individual do PBIX</strong><small>{SELLER_AUXILIARY_CAPTURE.periodLabel} · {SELLER_AUXILIARY_CAPTURE.totalSellers} responsáveis</small></div><b>{SELLER_AUXILIARY_CAPTURE.totalNegotiations}</b></header>
    {SELLER_AUXILIARY_CAPTURE.sellers.map((row,index)=><div className={insights.leaderRow} key={row.name}>
     <span className={insights.rank}>{String(index+1).padStart(2,'0')}</span>
     <div className={insights.leaderName}><strong>{row.name}</strong><span>negociações no indicador</span></div>
     <div className={insights.leaderTrack}><i style={{width:`${row.negotiations/max*100}%`}}/></div>
     <div className={insights.leaderValue}><strong>{row.negotiations}</strong><span>{percentText(percent(row.negotiations,SELLER_AUXILIARY_CAPTURE.totalNegotiations))}</span></div>
    </div>)}
    <p className={insights.sourceNote}>{SELLER_AUXILIARY_CAPTURE.note}</p>
   </section>
   <SdrQualityPanel/>
  </div>
 </div>;
}

function SdrQualityPanel() {
 const q=SDR_QUALITY_CAPTURE;
 const metrics=[
  {label:'Leads com SDR',value:q.leadsWithSdr,total:q.leads,detail:`${q.leadsWithoutSdr} sem SDR`},
  {label:'Reuniões com vendedora',value:q.meetingsWithSeller,total:q.meetings,detail:`${q.meetingsWithoutSeller} sem vendedora`},
  {label:'Vendas com vendedora',value:q.salesWithSeller,total:q.sales,detail:`${q.salesWithoutSeller} sem vendedora`},
 ];
 return <aside className={insights.qualityPanel}>
  <header className={insights.qualityHeader}><span>SDR / atribuição</span><strong>Qualidade do vínculo por pessoa</strong><small>Auditoria do PBIX em {q.capturedAt}. O painel deixa explícito o que tem e o que não tem pessoa atribuída.</small></header>
  {metrics.map(metric=>{const rate=percent(metric.value,metric.total);return <div className={insights.qualityMetric} key={metric.label}><div><span>{metric.label}</span><strong>{metric.value}/{metric.total}</strong></div><div className={insights.qualityTrack}><i style={{width:`${rate}%`}}/></div><small>{percentText(rate)} atribuídos · {metric.detail}</small></div>;})}
  <p className={insights.sourceNote}>{q.note}</p>
 </aside>;
}

function ModeComparison() {
 return <div className={insights.section}>
  <div className={insights.modeTitle}><div><span>Modalidade</span><strong>Online × Presencial</strong><small>Mesmo detalhamento do PBIX, com leitura visual mais clara.</small></div><b>{percentText(percent(COMMERCIAL_CAPTURE.sales,COMMERCIAL_CAPTURE.realized))} geral</b></div>
  <div className={extra.modeComparison}>{COMMERCIAL_CAPTURE.byType.map((row,index)=>{
   const showAccent=row.label==='Presencial'||row.label==='Online';
   const attendance=percent(row.realized,row.scheduled);
   const closing=percent(row.sales,row.realized);
   return <article className={`${extra.modeCard} ${showAccent?extra.modeCardPrimary:extra.modeCardMuted}`} key={row.label}>
    <header><div><span>{String(index+1).padStart(2,'0')}</span><h4>{row.label}</h4></div><strong>{percentText(closing)}</strong></header>
    <div className={extra.modeFlow}><div><span>Agendadas</span><strong>{row.scheduled}</strong></div><i/><div><span>Realizadas</span><strong>{row.realized}</strong></div><i/><div><span>Vendas</span><strong>{row.sales}</strong></div></div>
    <div className={extra.modeBars}><div><span>Comparecimento</span><b>{percentText(attendance)}</b><i><em style={{width:`${attendance}%`}}/></i></div><div><span>Fechamento</span><b>{percentText(closing)}</b><i><em style={{width:`${closing}%`}}/></i></div></div>
   </article>;
  })}</div>
 </div>;
}

function SdrPerformanceTable() {
 return <div className={insights.section}>
  <div className={insights.roleTabs}><span>SDR (Tabela)</span><span>Online</span><span>Presencial</span><span>Sem SDR</span></div>
  <div className={insights.roleTableWrap}><table className={insights.roleTable}><thead><tr><th>SDR</th><th>Leads</th><th>Reunião Agendada</th><th>% Agendada</th><th>Reunião Realizada</th><th>% Realizada</th><th>Vendas</th><th>% Vendas</th></tr></thead><tbody>{PBIX_SDR_ROSTER.map(name=><tr key={name}><th>{name}</th><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>)}<tr><th>Sem SDR</th><td>{SDR_QUALITY_CAPTURE.leadsWithoutSdr}</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr></tbody></table></div>
  <p className={insights.sourceNote}>Os nomes acima são a lista de SDR reconhecida pela própria regra <b>SDR Final</b> do PBIX. As métricas individuais ainda não foram extraídas; por isso ficam vazias em vez de repetir o total para cada pessoa. O recorte de auditoria comprovou {SDR_QUALITY_CAPTURE.leadsWithoutSdr} de {SDR_QUALITY_CAPTURE.leads} leads sem SDR aparente.</p>
 </div>;
}

function CommercialPbixLayout() {
 const presencial=COMMERCIAL_CAPTURE.byType.find(row=>row.label==='Presencial')!;
 const online=COMMERCIAL_CAPTURE.byType.find(row=>row.label==='Online')!;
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
    <SectionHeader eyebrow="COMERCIAL" title="Visão geral e conversão por reunião" description="A organização segue a leitura do PBIX, com o visual diferenciado do protótipo anterior." right={`${COMMERCIAL_CAPTURE.sales} vendas`}/>
    <div className={commercial.kpiGrid}>
     <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Leads</span><strong>{COMMERCIAL_CAPTURE.leads}</strong><small>Entradas no RD Marketing</small></article>
     <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Reuniões Agendadas</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong><small>{percentText(percent(COMMERCIAL_CAPTURE.scheduled,COMMERCIAL_CAPTURE.leads))} dos leads</small></article>
     <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Reuniões Realizadas</span><strong>{COMMERCIAL_CAPTURE.realized}</strong><small>{percentText(attendance)} das agendadas</small></article>
     <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Quantidade de Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong><small>{percentText(conversion)} das realizadas</small></article>
     <article className={`${commercial.kpi} ${commercial.kpiAccent}`}><span>Valor Venda</span><strong>{money(COMMERCIAL_CAPTURE.salesValue)}</strong><small>ticket {money(ticket)}</small></article>
    </div>
    <PremiumCommercialAnalysis/>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="VENDEDORAS" title="Conversão por Vendedor — visão individual" description="Não fica mais só no consolidado: os responsáveis encontrados no recorte PBIX aparecem individualmente." right={`${SELLER_AUXILIARY_CAPTURE.totalSellers} pessoas`}/>
    <SellerBreakdown/>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="MODALIDADE" title="Conversão por Vendedor — Online e Presencial" description="Mantém a separação original do PBIX e melhora a leitura de comparecimento e fechamento."/>
    <ModeComparison/>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="VENDAS" title="Evolução de Vendas" description="Quantidade, valor e modalidade permanecem na posição lógica do PBIX."/>
    <div className={commercial.salesOverview}><div><span>Quantidade de Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong></div><div><span>Valor Venda</span><strong>{money(COMMERCIAL_CAPTURE.salesValue)}</strong></div><div><span>Ticket Médio</span><strong>{money(ticket)}</strong></div><div><span>Presencial / Online</span><strong>{presencial.sales} / {online.sales}</strong></div></div>
    <div className={commercial.placeholder}>A série diária original ainda não foi recuperada; os totais exibidos são os valores reais do snapshot Comercial.</div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="DETALHAMENTO" title="Detalhamento de vendas" description="Nome, vendedor atribuído, fechamento, modalidade, valor, origem e influencer — como no PBIX."/>
    <div className={commercial.tableWrap}><table className={commercial.table}><thead><tr><th>Nome</th><th>Vendedor Atribuído</th><th>Data de fechamento</th><th>Tipo de agendamento</th><th>Valor da venda</th><th>Origem</th><th>Influencer</th></tr></thead><tbody><tr><td colSpan={7}>O detalhamento linha a linha das 9 vendas ainda não foi recuperado deste snapshot.</td></tr></tbody></table></div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="NUTRIÇÃO" title="Nutrição do Lead" description="Agendadas, comparecimento e ausência continuam antes dos motivos de perda, como no relatório original."/>
    <div className={commercial.nutritionGrid}><div className={commercial.nutritionSummary}><div><span>Reuniões Agendadas</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong></div><div><span>Compareceu</span><strong>{COMMERCIAL_CAPTURE.realized}</strong></div><div><span>% Comparecimento</span><strong>{percentText(attendance)}</strong></div></div><div className={commercial.lossBox}><strong>{COMMERCIAL_CAPTURE.scheduled-COMMERCIAL_CAPTURE.realized} sem realização comprovada no recorte</strong><span>Não classificamos tudo automaticamente como no-show sem a linha individual.</span></div></div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="PERDAS" title="Motivos de Perda das Reuniões Realizadas" description="O bloco permanece na mesma sequência do PBIX; a distribuição por motivo ainda precisa das linhas históricas."/>
    <div className={commercial.placeholder}>Sem inventar categorias ou percentuais: a distribuição por motivo de perda ainda não foi recuperada.</div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="PRÉ-VENDAS" title="TOTAL - PRÉ VENDAS" description="Resumo geral antes da tabela individual dos SDRs."/>
    <div className={commercial.preSalesGrid}><div className={commercial.preSalesBox}><header>Total comercial recuperado</header><div className={commercial.channelStats}><div><span>Leads</span><strong>{COMMERCIAL_CAPTURE.leads}</strong></div><div><span>Agendadas</span><strong>{COMMERCIAL_CAPTURE.scheduled}</strong></div><div><span>Realizadas</span><strong>{COMMERCIAL_CAPTURE.realized}</strong></div><div><span>Vendas</span><strong>{COMMERCIAL_CAPTURE.sales}</strong></div></div></div><div className={commercial.preSalesBox}><header>Atendimentos / TME</header><div className={commercial.placeholder}>Atendimentos Iniciados e TME Médio Minutos existem no PBIX, mas suas séries ainda não foram recuperadas.</div></div></div>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="SDR" title="PRÉ - VENDAS - PERFORMANCE DOS SDR 1" description="A separação agora segue a lista de SDR reconhecida pelo modelo do PBIX, sem transformar o consolidado em resultado individual." right={`${PBIX_SDR_ROSTER.length} SDRs`}/>
    <SdrPerformanceTable/>
   </section>

   <section className={commercial.pbixSection}>
    <SectionHeader eyebrow="RESUMO FINAL" title="Online × Total × Presencial" description="Fechamento da página conforme a organização do PBIX."/>
    <div className={commercial.bottomMatrix}>{matrix.map(col=><article className={commercial.matrixColumn} key={col.label}><header>{col.label}</header><div><span>Reuniões agendadas</span><b>{col.scheduled}</b></div><div><span>Reuniões realizadas</span><b>{col.realized}</b></div><div><span>Conversão realizada → venda</span><b>{percentText(col.conversion)}</b></div><div><span>Vendas</span><b>{col.sales}</b></div><div><span>Share das vendas</span><b>{percentText(col.share)}</b></div></article>)}</div>
    <div className={commercial.sourceNote}>Recorte Comercial capturado em {COMMERCIAL_CAPTURE.capturedAt}. {COMMERCIAL_CAPTURE.periodLabel}.</div>
   </section>
  </div>
 </div>;
}

function visualBoxStyle(page:ReportPage,visual:ReportVisual):CSSProperties {
 const p=visual.position;
 return {left:`${p.x/page.width*100}%`,top:`${p.y/page.height*100}%`,width:`${p.width/page.width*100}%`,height:`${p.height/page.height*100}%`};
}

function genericBars(count:number) {
 return Array.from({length:Math.max(4,Math.min(10,count))},(_,index)=>26+((index*37)%69));
}

function OriginalVisual({page,visual}:{page:ReportPage;visual:ReportVisual}) {
 const metric=historicalMetricFor(page.label,visual.title);
 const fields=[...new Set(visual.fields.map(field=>field.label))];
 const type=visual.type;
 const style=visualBoxStyle(page,visual);
 if(type==='slicer') return <section className={`${original.visual} ${original.slicer}`} style={style}><span>{visual.title}</span><div><b>{fields[0]??'Filtro'}</b><small>▾</small></div></section>;
 if(cardTypes.has(type)) return <section className={`${original.visual} ${original.card} ${metric?original.cardLoaded:''}`} style={style}><span>{visual.title}</span><strong>{metric?.display??'—'}</strong><small>{metric?.note??'valor histórico ainda não recuperado'}</small></section>;
 if(tableTypes.has(type)) return <section className={original.visual} style={style}><header className={original.visualHeader}><div><strong>{visual.title}</strong><small>Tabela</small></div></header><div className={original.tableBody}><table><thead><tr>{fields.slice(0,7).map(field=><th key={field}>{field}</th>)}</tr></thead><tbody className={original.emptyRows}>{Array.from({length:4},(_,row)=><tr key={row}>{fields.slice(0,7).map(field=><td key={`${row}-${field}`}>—</td>)}</tr>)}</tbody></table></div><div className={original.note}>Estrutura e posição preservadas do PBIX; linhas históricas ainda não recuperadas.</div></section>;
 if(type.toLowerCase().includes('donut')||type.toLowerCase().includes('pie')) return <section className={original.visual} style={style}><header className={original.visualHeader}><div><strong>{visual.title}</strong><small>{type}</small></div></header><div className={original.donutBody}><div className={original.donut}/></div><div className={original.legend}>{fields.map(field=><span key={field}>{field}</span>)}</div></section>;
 if(type.toLowerCase().includes('funnel')) return <section className={original.visual} style={style}><header className={original.visualHeader}><div><strong>{visual.title}</strong><small>{type}</small></div></header><div className={original.funnelBody}>{[100,78,56,37].map(width=><i key={width} style={{width:`${width}%`}}/>)}</div><div className={original.legend}>{fields.map(field=><span key={field}>{field}</span>)}</div></section>;
 const bars=genericBars(fields.length+3);
 return <section className={original.visual} style={style}><header className={original.visualHeader}><div><strong>{visual.title}</strong><small>{type}</small></div></header><div className={original.chartBody}><div className={original.chartGrid}/><div className={original.chartBars}>{bars.map((height,index)=><i key={index} style={{height:`${height}%`}}/>)}</div><div className={original.chartFoot}>{fields.join(' · ')||'Visual do PBIX'}</div></div></section>;
}

function OriginalPbixPage({page}:{page:ReportPage}) {
 const canvasHeight=Math.max(620,Math.round(1120*(page.height/page.width)));
 const slicers=page.visuals.filter(v=>v.type==='slicer').length;
 const cards=page.visuals.filter(v=>cardTypes.has(v.type)).length;
 const tables=page.visuals.filter(v=>tableTypes.has(v.type)).length;
 const charts=page.visuals.length-slicers-cards-tables;
 return <section><header className={original.pageInfo}><div><span>ORGANIZAÇÃO DO PBIX</span><h3>{page.label}</h3><p>{page.visuals.length} objetos preservados pela posição e ordem do relatório original.</p></div><small>{cards} cards · {charts} gráficos · {tables} tabelas · {slicers} filtros</small></header><div className={original.viewport}><div className={original.canvas} style={{height:canvasHeight}}>{page.visuals.map(visual=><OriginalVisual key={visual.id} page={page} visual={visual}/>)}</div></div></section>;
}

export function PbixCanvas({page,collectionLabel,onNavigate}:{page:ReportPage;collectionLabel:string;onNavigate:(id:string)=>void}) {
 void collectionLabel;
 const isCommercial=page.label==='Comercial';
 const stats=historyStatsForPage(page.label);
 const detail=PBIX_REPORT.pages.find(p=>p.label===(page.label==='Comercial'?'Detalhe dos Pipelines':'detalhe venda'));
 return <>
  <section className={extra.snapshotBar} aria-label="Base histórica utilizada"><div className={extra.snapshotIdentity}><Database size={18}/><div><span>{PBIX_HISTORY.modeLabel}</span><strong>{PBIX_HISTORY.fileName}</strong><small>Base analisada em {PBIX_HISTORY.capturedLabel} · sem atualização automática</small></div></div><div className={extra.snapshotStats}>{stats.map(stat=><div key={`${stat.label}-${stat.source}`}><strong>{stat.value}</strong><span>{stat.label}</span><small>{stat.source}</small></div>)}</div></section>
  {isCommercial?<CommercialPbixLayout/>:<OriginalPbixPage page={page}/>} 
  {['Dashboard','Comercial','Marketing v2'].includes(page.label)&&detail&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(detail.id)}>{page.label==='Comercial'?'Abrir detalhe dos pipelines':'Abrir detalhe de venda'}</button>}
  {page.hidden&&<button type="button" className={extra.detailLink} onClick={()=>onNavigate(PBIX_REPORT.pages.find(p=>p.label==='Comercial')!.id)}>Voltar ao Comercial</button>}
 </>;
}
