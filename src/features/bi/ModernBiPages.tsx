import { type CSSProperties, type ReactNode } from 'react';
import { Database } from 'lucide-react';
import { COMMERCIAL_CAPTURE } from './pbix-history';
import { PBIX_REPORT, type ReportPage } from './report-contract';
import {
  AGENDA_SNAPSHOT,
  COMMERCIAL_SDR,
  COMMERCIAL_SELLERS,
  COMMERCIAL_VISIBLE_SALES,
  EXECUTIVE_SNAPSHOT,
  FINANCE_SNAPSHOT,
  MARKETING_SNAPSHOT,
  PRODUCTIVITY_SNAPSHOT,
  SNAPSHOT_ACCESS,
  type PersonPerformance,
} from './pbix-page-snapshots';
import ui from './ModernBiPages.module.css';

const pct=(value:number,total:number)=>total?value/total*100:0;
const pctText=(value:number)=>`${value.toFixed(1).replace('.',',')}%`;
const money=(value:number)=>`R$ ${value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const n=(value:number|null|undefined)=>value==null?'—':value.toLocaleString('pt-BR');

type FunnelValue={label:string;value:number;note?:string};

function SnapshotGate({period}:{period:string}) {
  return <div className={ui.snapshotGate}>
    <div><Database size={17}/><div><strong>Snapshot histórico liberado no Admin</strong><span>{SNAPSHOT_ACCESS.source} · {SNAPSHOT_ACCESS.mode}</span><small>{SNAPSHOT_ACCESS.note}</small></div></div>
    <div className={ui.snapshotDates}><b>Histórico desde {SNAPSHOT_ACCESS.availableFrom}</b><b>Recorte da página: {period}</b><b>Arquivo analisado {SNAPSHOT_ACCESS.sourceCapturedAt}</b></div>
  </div>;
}

function Hero({eyebrow,title,description,badge,metrics}:{eyebrow:string;title:string;description:string;badge:string;metrics:{label:string;value:string;note:string;accent?:boolean}[]}) {
  return <section className={ui.hero}>
    <header className={ui.heroHeader}><div><span>{eyebrow}</span><h3>{title}</h3><p>{description}</p></div><div className={ui.heroBadge}>{badge}</div></header>
    <div className={ui.metricRail}>{metrics.map(metric=><article className={ui.metric} key={metric.label}><span>{metric.label}</span><strong>{metric.accent?<em>{metric.value}</em>:metric.value}</strong><small>{metric.note}</small></article>)}</div>
  </section>;
}

function Section({eyebrow,title,description,right,children}:{eyebrow:string;title:string;description:string;right?:string;children:ReactNode}) {
  return <section className={ui.section}><header className={ui.sectionHeader}><div><span>{eyebrow}</span><h4>{title}</h4><p>{description}</p></div>{right&&<b>{right}</b>}</header>{children}</section>;
}

function Funnel({values}:{values:readonly FunnelValue[]}) {
  return <div className={ui.flow}>{values.map((item,index)=><div key={item.label} style={{display:'contents'}}>
    <div className={ui.flowNode}><span>{item.label}</span><strong>{item.value.toLocaleString('pt-BR')}</strong><small>{item.note ?? (index===0?'base do funil':`${pctText(pct(item.value,values[index-1].value))} da etapa anterior`)}</small></div>
    {index<values.length-1&&<div className={ui.flowArrow}><b>{pctText(pct(values[index+1].value,item.value))}</b></div>}
  </div>)}</div>;
}

function Radial({label,value,detail}:{label:string;value:number;detail:string}) {
  const safe=Math.max(0,Math.min(100,value));
  return <div className={ui.radial}><div className={ui.ring} style={{'--rate':`${safe*3.6}deg`} as CSSProperties}><strong>{pctText(value)}</strong></div><div><span>{label}</span><strong>{detail}</strong></div></div>;
}

function PersonTable({rows,showLeads=false,showScheduled=false,showRevenue=false,total}:{rows:readonly PersonPerformance[];showLeads?:boolean;showScheduled?:boolean;showRevenue?:boolean;total?:PersonPerformance}) {
  return <div className={ui.dataTableWrap}><table className={ui.dataTable}><thead><tr><th>Pessoa</th>{showLeads&&<th>Leads</th>}{showScheduled&&<th>Agendadas</th>}<th>Realizadas</th><th>Vendas</th><th>Conversão</th>{showRevenue&&<th>Valor</th>}</tr></thead><tbody>{rows.map(row=>{
    const conversion=row.sales!=null&&row.realized!=null?pct(row.sales,row.realized):null;
    return <tr key={row.name}><th>{row.name}{row.note&&<span className={ui.muted}> · {row.note}</span>}</th>{showLeads&&<td>{n(row.leads)}</td>}{showScheduled&&<td>{n(row.scheduled)}</td>}<td>{n(row.realized)}</td><td>{n(row.sales)}</td><td>{conversion==null?'—':pctText(conversion)}</td>{showRevenue&&<td>{row.revenue==null?'—':money(row.revenue)}</td>}</tr>;
  })}</tbody>{total&&<tfoot><tr><th>Total</th>{showLeads&&<td>{n(total.leads)}</td>}{showScheduled&&<td>{n(total.scheduled)}</td>}<td>{n(total.realized)}</td><td>{n(total.sales)}</td><td>{total.sales!=null&&total.realized!=null?pctText(pct(total.sales,total.realized)):'—'}</td>{showRevenue&&<td>{total.revenue==null?'—':money(total.revenue)}</td>}</tr></tfoot>}</table></div>;
}

function Leaderboard({rows,valueKey,label}:{rows:readonly PersonPerformance[];valueKey:'leads'|'realized'|'sales'|'revenue';label:string}) {
  const values=rows.map(row=>Number(row[valueKey]??0));
  const max=Math.max(1,...values);
  return <div className={ui.ranking}>{rows.map((row,index)=>{
    const value=Number(row[valueKey]??0);
    return <div className={ui.rankRow} key={`${label}-${row.name}`}><span className={ui.rank}>{String(index+1).padStart(2,'0')}</span><div className={ui.rankName}><strong>{row.name}</strong><small>{row.note||label}</small></div><div className={ui.track}><i style={{width:`${value/max*100}%`}}/></div><div className={ui.rankValue}><strong>{valueKey==='revenue'?money(value):n(value)}</strong><span>{label}</span></div><div className={ui.rankValue}><strong>{row.realized!=null&&row.sales!=null?pctText(pct(row.sales,row.realized)):'—'}</strong><span>conv.</span></div></div>;
  })}</div>;
}

function VisualCatalog({page}:{page:ReportPage}) {
  const unique=[...new Set(page.visuals.map(v=>v.title).filter(Boolean))];
  return <Section eyebrow="COBERTURA PBIX" title="Objetos preservados desta página" description="A experiência nova usa a função da página, mas mantém referência de todos os visuais originais." right={`${page.visuals.length} objetos`}><div className={ui.visualCatalog}>{unique.map(title=><span key={title}>{title}</span>)}</div></Section>;
}

function DashboardPage({page}:{page:ReportPage}) {
  const d=EXECUTIVE_SNAPSHOT;
  const overall:readonly FunnelValue[]=[
    {label:'Leads',value:d.leads,note:'entrada do recorte'},
    {label:'Agendadas',value:d.scheduled},
    {label:'Realizadas',value:d.realized},
    {label:'Vendas',value:d.sales},
  ];
  return <div className={`${ui.page} ${ui.dashboard}`}>
    <SnapshotGate period={d.period}/>
    <Hero eyebrow="EXECUTIVO" title="Pulso da operação" description="Abertura executiva para enxergar volume, conversão, atribuição e anomalias antes de entrar nos detalhes de cada área." badge={d.period} metrics={[
      {label:'Leads',value:n(d.leads),note:'total do recorte',accent:true},
      {label:'Reuniões agendadas',value:n(d.scheduled),note:pctText(pct(d.scheduled,d.leads))+' dos leads'},
      {label:'Reuniões realizadas',value:n(d.realized),note:pctText(pct(d.realized,d.scheduled))+' das agendadas'},
      {label:'Vendas',value:n(d.sales),note:pctText(pct(d.sales,d.realized))+' das realizadas',accent:true},
      {label:'Valor Venda',value:money(d.salesValue),note:'PBIX exibiu venda com valor zerado'},
    ]}/>
    <div className={ui.twoCol}>
      <Section eyebrow="JORNADA" title="Funil executivo" description="A leitura preserva o recorte do PBIX e evidencia onde a operação perde volume." right="Conversão 50,0%"><Funnel values={overall}/></Section>
      <Section eyebrow="EFICIÊNCIA" title="Taxas críticas" description="Indicadores rápidos para decidir onde investigar primeiro."><div className={ui.radialGrid}><Radial label="Lead → agendamento" value={pct(d.scheduled,d.leads)} detail="qualificação"/><Radial label="Agendamento → reunião" value={pct(d.realized,d.scheduled)} detail="comparecimento"/><Radial label="Reunião → venda" value={pct(d.sales,d.realized)} detail="fechamento"/><Radial label="Lead → venda" value={pct(d.sales,d.leads)} detail="conversão final"/></div></Section>
    </div>
    <div className={ui.twoCol}>
      <Section eyebrow="SDR" title="Pré-vendas por pessoa" description="Separação individual conforme o PBIX; linhas sem responsável permanecem explícitas." right="179 leads"><PersonTable rows={d.sdrs} showLeads showScheduled total={{name:'Total',leads:d.leads,scheduled:d.scheduled,realized:d.realized,sales:d.sales}}/></Section>
      <Section eyebrow="ORIGEM" title="Distribuição de entrada" description="Origem sem identificação fica visível em vez de ser escondida."><div className={ui.originBars}>{d.origin.map(row=><div className={ui.originRow} key={row.name}><span>{row.name}</span><div className={ui.originTrack}><i style={{width:`${row.leads/Math.max(...d.origin.map(x=>x.leads))*100}%`}}/></div><strong>{row.leads}</strong></div>)}</div></Section>
    </div>
    <Section eyebrow="ALERTAS" title="Leitura executiva de qualidade" description="Pontos confirmados no relatório que precisam continuar visíveis na nova experiência."><div className={ui.alertGrid}><div className={ui.alert}><span>VENDA</span><strong>1 venda com Valor Venda = R$ 0</strong><p>Não corrigimos visualmente um dado que o modelo ainda precisa explicar.</p></div><div className={ui.alert}><span>SDR</span><strong>500% em reunião agendada</strong><p>Numerador e denominador não pertencem à mesma coorte no recorte executivo.</p></div><div className={ui.alert}><span>ATRIBUIÇÃO</span><strong>Grande volume sem identificação</strong><p>O painel mantém “sem SDR/origem” como categoria de controle.</p></div></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function CommercialPage({page}:{page:ReportPage}) {
  const c=COMMERCIAL_CAPTURE;
  const ticket=c.salesValue/c.sales;
  const sdrTotal=COMMERCIAL_SDR.total;
  return <div className={`${ui.page} ${ui.commercial}`}>
    <SnapshotGate period="Setembro/2026 · recortes visíveis do Comercial"/>
    <Hero eyebrow="COMERCIAL" title="Jornada comercial e performance da equipe" description="O topo mantém os números centrais do PBIX e a parte operacional separa vendedora, SDR e modalidade — não apenas o consolidado." badge="Snapshot Comercial" metrics={[
      {label:'Leads',value:n(c.leads),note:'entradas no RD Marketing',accent:true},
      {label:'Reuniões agendadas',value:n(c.scheduled),note:pctText(pct(c.scheduled,c.leads))+' dos leads'},
      {label:'Reuniões realizadas',value:n(c.realized),note:pctText(pct(c.realized,c.scheduled))+' comparecimento'},
      {label:'Vendas',value:n(c.sales),note:pctText(pct(c.sales,c.realized))+' conversão',accent:true},
      {label:'Valor vendido',value:money(c.salesValue),note:'ticket '+money(ticket)},
    ]}/>
    <div className={ui.twoCol}>
      <Section eyebrow="FUNIL" title="Funil comercial" description="Volume, retenção e perda entre etapas em uma única leitura." right={`${c.sales} vendas`}><Funnel values={c.funnel}/></Section>
      <Section eyebrow="EFICIÊNCIA" title="Conversões do processo" description="Leitura radial para destacar gargalos."><div className={ui.radialGrid}><Radial label="Agendamento" value={pct(c.scheduled,c.leads)} detail="Lead → reunião"/><Radial label="Comparecimento" value={pct(c.realized,c.scheduled)} detail="Agendada → realizada"/><Radial label="Fechamento" value={pct(c.sales,c.realized)} detail="Realizada → venda"/><Radial label="Conversão total" value={pct(c.sales,c.leads)} detail="Lead → venda"/></div></Section>
    </div>
    <Section eyebrow="VENDEDORAS" title="Conversão por vendedora" description="A equipe aparece pessoa por pessoa. O residual representa linhas fora do scroll do PBIX, sem inventar nomes." right={`${COMMERCIAL_SELLERS.totalRealized} reuniões`}><Leaderboard rows={COMMERCIAL_SELLERS.rows} valueKey="realized" label="reuniões"/><PersonTable rows={COMMERCIAL_SELLERS.rows} total={{name:'Total',realized:COMMERCIAL_SELLERS.totalRealized,sales:COMMERCIAL_SELLERS.totalSales}}/></Section>
    <Section eyebrow="SDR" title="Pré-vendas — performance por SDR" description="Leads, agendamentos, comparecimento e vendas ficam separados por pessoa; “Sem SDR” é uma linha de controle real do PBIX." right={`${sdrTotal.leads} leads`}><PersonTable rows={COMMERCIAL_SDR.rows} showLeads showScheduled total={{name:'Total',...sdrTotal}}/></Section>
    <div className={ui.twoCol}>
      <Section eyebrow="ONLINE" title="Vendedoras — Online" description="Reuniões realizadas e vendas por responsável." right="16 realizadas · 2 vendas"><PersonTable rows={COMMERCIAL_SELLERS.online} total={{name:'Total',realized:16,sales:2}}/></Section>
      <Section eyebrow="PRESENCIAL" title="Vendedoras — Presencial" description="O mesmo recorte para a operação presencial." right="18 realizadas · 7 vendas"><PersonTable rows={COMMERCIAL_SELLERS.presencial} total={{name:'Total',realized:18,sales:7}}/></Section>
    </div>
    <Section eyebrow="NUTRIÇÃO" title="Comparecimento por SDR" description="O no-show deixa de ser só uma taxa geral e mostra quais linhas concentram perda."><PersonTable rows={COMMERCIAL_SDR.nutrition} showScheduled total={{name:'Total',scheduled:283,realized:48}}/></Section>
    <Section eyebrow="DETALHAMENTO" title="Vendas visíveis no snapshot" description="Registros que ficaram legíveis no detalhamento do PBIX. O total geral continua 9 vendas / R$ 241.470,00." right={`${COMMERCIAL_VISIBLE_SALES.length} linhas visíveis`}><div className={ui.dataTableWrap}><table className={ui.dataTable}><thead><tr><th>Cliente</th><th>Vendedora</th><th>Fechamento</th><th>Modalidade</th><th>Valor</th><th>Origem</th></tr></thead><tbody>{COMMERCIAL_VISIBLE_SALES.map(row=><tr key={`${row.client}-${row.closedAt}`}><th>{row.client}</th><td>{row.seller}</td><td>{row.closedAt}</td><td>{row.mode}</td><td>{money(row.value)}</td><td>{row.origin}</td></tr>)}</tbody></table></div><div className={ui.detailCount}>O scroll do PBIX não deixou duas das nove vendas visíveis na captura. Elas não foram inventadas no painel.</div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function MarketingPage({page}:{page:ReportPage}) {
  const m=MARKETING_SNAPSHOT;
  const max=Math.max(...m.origins.map(x=>x.leads));
  return <div className={`${ui.page} ${ui.marketing}`}>
    <SnapshotGate period={m.period}/>
    <Hero eyebrow="MARKETING" title="Aquisição, origem e conversão" description="A página prioriza origem/campanha, qualidade do tracking e o caminho até venda; equipe aparece em blocos próprios." badge="Marketing / Consultoria" metrics={[
      {label:'Leads',value:n(m.leads),note:'volume do mês',accent:true},
      {label:'Reuniões agendadas',value:n(m.scheduled),note:pctText(pct(m.scheduled,m.leads))+' dos leads'},
      {label:'Reuniões realizadas',value:n(m.realized),note:pctText(pct(m.realized,m.scheduled))+' das agendadas'},
      {label:'Vendas',value:n(m.sales),note:pctText(pct(m.sales,m.realized))+' das realizadas',accent:true},
      {label:'Faturamento',value:money(m.revenue),note:'ticket '+money(m.ticket)},
    ]}/>
    <div className={ui.twoCol}>
      <Section eyebrow="ORIGEM" title="Leads por origem" description="O volume sem origem aparece em primeiro plano porque é um problema de dados, não uma categoria a esconder." right={`${n(m.origins[0].leads)} não informados`}><div className={ui.originBars}>{m.origins.map(row=><div className={ui.originRow} key={row.name}><span>{row.name}</span><div className={ui.originTrack}><i style={{width:`${row.leads/max*100}%`}}/></div><strong>{row.leads}</strong></div>)}</div></Section>
      <Section eyebrow="INVESTIMENTO" title="Eficiência do tráfego" description="Investimento fica ligado ao canal que realmente possui custo no snapshot."><div className={ui.marketingMatrix}><div className={ui.marketingCell}><span>Investimento</span><strong>{money(m.investment)}</strong></div><div className={ui.marketingCell}><span>Custo por lead</span><strong>{money(m.investment/m.leads)}</strong></div><div className={ui.marketingCell}><span>Custo / agendada</span><strong>{money(m.investment/m.scheduled)}</strong></div><div className={ui.marketingCell}><span>Custo / realizada</span><strong>{money(m.investment/m.realized)}</strong></div><div className={ui.marketingCell}><span>Custo / venda</span><strong>{money(m.investment/m.sales)}</strong></div><div className={ui.marketingCell}><span>Instagram orgânico</span><strong>10 vendas</strong></div></div></Section>
    </div>
    <Section eyebrow="FUNIL POR ORIGEM" title="Conversão de origem até venda" description="A matriz usa a mesma sequência do PBIX, sem reduzir tudo a um único percentual."><div className={ui.dataTableWrap}><table className={ui.dataTable}><thead><tr><th>Origem</th><th>Leads</th><th>Agendadas</th><th>% Agendamento</th><th>Realizadas</th><th>% Realizada</th><th>Vendas</th><th>% Venda</th></tr></thead><tbody>{m.origins.map(row=><tr key={row.name}><th>{row.name}{row.note&&<span className={ui.warning}> · {row.note}</span>}</th><td>{row.leads}</td><td>{row.scheduled}</td><td>{pctText(pct(row.scheduled,row.leads))}</td><td>{row.realized}</td><td>{pctText(pct(row.realized,row.scheduled))}</td><td>{row.sales}</td><td>{pctText(pct(row.sales,row.realized))}</td></tr>)}</tbody><tfoot><tr><th>Total</th><td>{m.leads}</td><td>{m.scheduled}</td><td>{pctText(pct(m.scheduled,m.leads))}</td><td>{m.realized}</td><td>{pctText(pct(m.realized,m.scheduled))}</td><td>{m.sales}</td><td>{pctText(pct(m.sales,m.realized))}</td></tr></tfoot></table></div></Section>
    <div className={ui.twoCol}>
      <Section eyebrow="SDR" title="Performance por SDR" description="Atribuição individual fica explícita e anomalias acima de 100% permanecem sinalizadas." right="Pré-vendas"><PersonTable rows={m.sdrs} showLeads showScheduled total={{name:'Total',leads:m.leads,scheduled:m.scheduled,realized:m.realized,sales:m.sales}}/></Section>
      <Section eyebrow="VENDEDORAS" title="Conversão presencial por responsável" description="Venda e reunião por vendedora no bloco comercial do Marketing." right="25 reuniões · 9 vendas"><PersonTable rows={m.presencialSellers} total={{name:'Total',realized:25,sales:9}}/></Section>
    </div>
    <Section eyebrow="QUALIDADE" title="Tracking e atribuição" description="O painel destaca o que precisa de correção na fonte."><div className={ui.alertGrid}><div className={ui.alert}><span>ORIGEM</span><strong>988 / 1.555 sem origem</strong><p>63,5% dos leads do recorte aparecem sem identificação de origem.</p></div><div className={ui.alert}><span>COORTE</span><strong>Google: 2 agendadas → 4 realizadas</strong><p>200% de reunião realizada indica datas/coortes diferentes ou outro problema de modelagem.</p></div><div className={ui.alert}><span>ATRIBUIÇÃO</span><strong>Campanha e UTM precisam ser preservadas</strong><p>A página passa a tratar Fonte, Campanha e responsável como dimensões diferentes.</p></div></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function FinancePage({page}:{page:ReportPage}) {
  const f=FINANCE_SNAPSHOT;
  const agingMax=Math.max(...f.aging.map(x=>x.value));
  return <div className={`${ui.page} ${ui.finance}`}>
    <SnapshotGate period={f.period}/>
    <Hero eyebrow="FINANCEIRO" title="Caixa, cobrança e saúde da carteira" description="A página privilegia reconciliação e risco: recebido, vencido, cobrança, aging, compromissos e composição da carteira." badge="Financeiro" metrics={[
      {label:'Recebidos',value:money(f.received),note:`${f.receivedClients} clientes`,accent:true},
      {label:'A receber',value:money(f.receivable),note:`${f.dueClients} clientes`},
      {label:'Vencido',value:money(f.overdue),note:`${f.overdueClients} clientes`},
      {label:'Em cobrança',value:money(f.collection),note:`${f.collectionClients} clientes`,accent:true},
      {label:'ROI Total',value:'—',note:'sem base suficiente no PBIX'},
    ]}/>
    <div className={ui.twoCol}>
      <Section eyebrow="AGING" title="Cobrança por faixa de atraso" description="Distribuição das faixas visíveis no PBIX; diferença para o total de cobrança continua tratada como reconciliação." right={money(f.collection)}><div className={ui.aging}>{f.aging.map(row=><div className={ui.agingRow} key={row.label}><span>{row.label}</span><div className={ui.agingTrack}><i style={{width:`${row.value/agingMax*100}%`}}/></div><b>{money(row.value)}</b></div>)}</div></Section>
      <Section eyebrow="CIRURGIAS" title="Compromissos a pagar" description="Agenda financeira de cirurgias identificada no PBIX." right={money(f.surgeryPayable)}><div className={ui.dataTableWrap}><table className={ui.dataTable}><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>{f.surgeryRows.map((row,index)=><tr key={`${row.date}-${index}`}><th>{row.date}</th><td>{row.description}</td><td>{money(row.value)}</td></tr>)}</tbody><tfoot><tr><th>Total</th><td/><td>{money(f.surgeryPayable)}</td></tr></tfoot></table></div></Section>
    </div>
    <Section eyebrow="SAÚDE FINANCEIRA" title="Vendas, perdas e saldo" description="A composição deixa visível a inconsistência do Devalor que não reduzia o saldo no visual auditado."><div className={ui.formula}><div className={ui.formulaCard}><span>Vendas</span><strong>{f.health.salesQty}</strong><small>{money(f.health.salesValue)}</small></div><div className={ui.formulaSign}>−</div><div className={ui.formulaCard}><span>Devalor</span><strong>{f.health.devalorQty}</strong><small>{money(f.health.devalorValue)}</small></div><div className={ui.formulaSign}>=</div><div className={ui.formulaCard}><span>Saldo exibido no PBIX</span><strong>{f.health.balanceQty}</strong><small>{money(f.health.balanceValue)} · revisar regra</small></div></div></Section>
    <Section eyebrow="CARTEIRA" title="Carteira administrada" description="Reconciliação que fecha corretamente no PBIX e deve ser preservada." right={money(f.portfolio.totalValue)}><div className={ui.formula}><div className={ui.formulaCard}><span>Base ativa</span><strong>{f.portfolio.activeQty}</strong><small>{money(f.portfolio.activeValue)}</small></div><div className={ui.formulaSign}>+</div><div className={ui.formulaCard}><span>Vendas</span><strong>{f.portfolio.salesQty}</strong><small>{money(f.portfolio.salesValue)}</small></div><div className={ui.formulaSign}>+</div><div className={ui.formulaCard}><span>Vouchers</span><strong>{f.portfolio.voucherQty}</strong><small>{money(f.portfolio.voucherValue)}</small></div></div><div className={ui.detailCount}>Total: {f.portfolio.totalQty} itens · {money(f.portfolio.totalValue)}</div></Section>
    <Section eyebrow="CONTROLE" title="Pontos que exigem conferência" description="Financeiro mantém foco em reconciliação, não em decoração."><div className={ui.alertGrid}><div className={ui.alert}><span>ROI</span><strong>ROI Total vazio</strong><p>Não é preenchido artificialmente.</p></div><div className={ui.alert}><span>AGING</span><strong>Faixas não fecham com Em Cobrança</strong><p>Diferença permanece como alerta de universo/filtro.</p></div><div className={ui.alert}><span>DRE</span><strong>Filtros de período independentes</strong><p>Visuais com escopos próprios precisam ser tratados separadamente.</p></div></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function ProductivityPage({page}:{page:ReportPage}) {
  const p=PRODUCTIVITY_SNAPSHOT;
  const withSdr=p.leads-204;
  const withSeller=p.realized-43;
  const salesWithSeller=p.sales-1;
  return <div className={`${ui.page} ${ui.productivity}`}>
    <SnapshotGate period={p.period}/>
    <Hero eyebrow="PRODUTIVIDADE" title="Performance e qualidade de atribuição" description="SDRs e vendedoras são tratados como papéis diferentes. O painel não repete 49 reuniões para cada SDR, porque essa repetição é justamente um erro visível no PBIX." badge="Operação diária" metrics={[
      {label:'Leads captados',value:n(p.leads),note:'período do print',accent:true},
      {label:'Reuniões agendadas',value:'—',note:'PBIX sem valor no card'},
      {label:'Reuniões realizadas',value:n(p.realized),note:'total do recorte'},
      {label:'Vendas',value:n(p.sales),note:money(p.soldValue),accent:true},
      {label:'Leads sem SDR',value:'204',note:'92,3% do total'},
    ]}/>
    <Section eyebrow="QUALIDADE" title="Atribuição de SDR e vendedora" description="Antes do ranking, o painel mostra quanto da operação possui identidade confiável."><div className={ui.qualityHero}><div className={ui.qualityList}><div className={ui.qualityItem}><span>Leads com SDR</span><div className={ui.qualityTrack}><i style={{width:`${pct(withSdr,p.leads)}%`}}/></div><b>{withSdr}/{p.leads}</b></div><div className={ui.qualityItem}><span>Reuniões com vendedora</span><div className={ui.qualityTrack}><i style={{width:`${pct(withSeller,p.realized)}%`}}/></div><b>{withSeller}/{p.realized}</b></div><div className={ui.qualityItem}><span>Vendas com vendedora</span><div className={ui.qualityTrack}><i style={{width:`${pct(salesWithSeller,p.sales)}%`}}/></div><b>{salesWithSeller}/{p.sales}</b></div></div><div className={ui.qualityCallout}><span>PRIORIDADE</span><strong>204 leads sem SDR</strong><p>A ausência deixa de ficar escondida no total. O bloco por pessoa mostra exatamente onde a atribuição está faltando.</p></div></div></Section>
    <div className={ui.twoCol}>
      <Section eyebrow="SDR" title="Leads por SDR" description="Só exibimos como individual o que o PBIX permite atribuir com segurança; as 49 reuniões repetidas são descartadas como métrica individual." right="221 leads"><Leaderboard rows={p.sdrs} valueKey="leads" label="leads"/><PersonTable rows={p.sdrs} showLeads total={{name:'Total',leads:p.leads,realized:p.realized,sales:p.sales}}/></Section>
      <Section eyebrow="VENDEDORAS" title="Reuniões e vendas por vendedora" description="A linha sem vendedora fica visível e é tratada como dado operacional crítico." right={money(p.soldValue)}><Leaderboard rows={p.sellers} valueKey="realized" label="reuniões"/><PersonTable rows={p.sellers} showRevenue total={{name:'Total',realized:p.realized,sales:p.sales,revenue:p.soldValue}}/></Section>
    </div>
    <Section eyebrow="ALERTAS" title="Inconsistências do visual original" description="Não mascaramos os problemas de modelagem enquanto migramos a experiência."><div className={ui.alertGrid}><div className={ui.alert}><span>SDR</span><strong>49 reuniões repetidas em várias linhas</strong><p>Indicador individual não respeitava o contexto do SDR.</p></div><div className={ui.alert}><span>VENDEDORA</span><strong>43/49 reuniões sem vendedora</strong><p>87,8% do volume sem atribuição no visual.</p></div><div className={ui.alert}><span>VENDA</span><strong>R$ 64.050 sem vendedora</strong><p>Uma das quatro vendas ficou sem dona no recorte auditado.</p></div></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function AgendaPage({page}:{page:ReportPage}) {
  const a=AGENDA_SNAPSHOT;
  return <div className={`${ui.page} ${ui.agenda}`}>
    <SnapshotGate period={a.period}/>
    <Hero eyebrow="AGENDA" title="Agenda operacional" description="A página vira um painel de operação: eventos do dia, status, calendários e contexto de responsabilidade sem confundir criador do Google com dono comercial." badge={a.focusDate} metrics={[
      {label:'Agendamentos hoje',value:n(a.appointmentsToday),note:'eventos do dia',accent:true},
      {label:'Confirmados',value:n(a.confirmedToday),note:'100% do dia'},
      {label:'Sem retorno',value:n(a.noReturnToday),note:'status agenda'},
      {label:'Remarcado',value:n(a.rescheduledToday),note:'status agenda'},
      {label:'Fila de espera',value:n(a.waitingToday),note:`${a.monthEvents} no mês · ${a.totalEvents} total`},
    ]}/>
    <Section eyebrow="HOJE" title="Terça-feira · 29 de setembro" description="Eventos do dia separados dos indicadores comerciais."><div className={ui.agendaToday}><div><span>Agendamentos</span><strong>{a.appointmentsToday}</strong></div><div><span>Confirmado</span><strong>{a.confirmedToday}</strong></div><div><span>Sem retorno</span><strong>{a.noReturnToday}</strong></div><div><span>Remarcado</span><strong>{a.rescheduledToday}</strong></div><div><span>Fila de espera</span><strong>{a.waitingToday}</strong></div></div><div className={ui.agendaLayout}><aside className={ui.agendaSidebar}><strong>Calendários</strong><span>{a.monthEvents} eventos em setembro · {a.totalEvents} no histórico mostrado</span><div className={ui.calendarLegend}>{a.calendars.map(name=><div key={name}><i/><span>{name}</span></div>)}</div></aside><div className={ui.agendaBoard}>{a.todayRows.map(row=><div className={ui.agendaEvent} key={row.title}><i/><div><strong>{row.title}</strong><span>{row.owner}</span></div><b>{row.status}</b></div>)}<div className={ui.alert}><span>REGRA</span><strong>Criador ≠ responsável comercial</strong><p>O novo layout evita usar o criador do Google Calendar como substituto automático de SDR ou vendedora.</p></div></div></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function DetailPage({page}:{page:ReportPage}) {
  const pipeline=page.label==='Detalhe dos Pipelines';
  const columns=pipeline?['Data Entrada','Etapa','Deal','Vendedor','Status Negociação','Valor','Quantidade']:['Nome','Responsável','Data de fechamento','Tipo de agendamento','Valor da venda'];
  return <div className={`${ui.page} ${ui.detail}`}>
    <SnapshotGate period="Histórico do PBIX"/>
    <Hero eyebrow="DRILL-DOWN" title={page.label} description={pipeline?'Página de investigação por pipeline, etapa, deal e vendedor.':'Página de investigação de venda, responsável, fechamento, modalidade e valor.'} badge="Detalhamento" metrics={[
      {label:'Objetos do PBIX',value:n(page.visuals.length),note:'estrutura original',accent:true},
      {label:'Filtros',value:n(page.visuals.filter(v=>v.type==='slicer').length),note:'preservados'},
      {label:'Tabelas',value:n(page.visuals.filter(v=>v.type==='tableEx'||v.type==='pivotTable').length),note:'drill-down'},
      {label:'Gráficos',value:n(page.visuals.filter(v=>!['slicer','tableEx','pivotTable','card','cardVisual','multiRowCard'].includes(v.type)).length),note:'apoio visual'},
      {label:'Base',value:'PBIX',note:'snapshot histórico'},
    ]}/>
    <Section eyebrow="ESTRUTURA" title={pipeline?'Pipeline + tabela detalhada':'Tabela detalhada de vendas'} description="O detalhamento fica mais próximo de uma ferramenta de investigação do que de um dashboard."><div className={ui.dataTableWrap}><table className={ui.dataTable}><thead><tr>{columns.map(col=><th key={col}>{col}</th>)}</tr></thead><tbody><tr><td colSpan={columns.length}>Estrutura pronta para receber as linhas completas do snapshot. O catálogo do PBIX abaixo preserva todos os campos e visuais identificados.</td></tr></tbody></table></div></Section>
    <VisualCatalog page={page}/>
  </div>;
}

function GenericPage({page}:{page:ReportPage}) {
  return <div className={`${ui.page} ${ui.detail}`}><SnapshotGate period="Histórico do PBIX"/><Hero eyebrow="RELATÓRIO" title={page.label} description="Página preservada no novo módulo com cobertura dos objetos originais; a composição específica será ativada conforme os dados recuperados." badge="PBIX histórico" metrics={[
    {label:'Objetos',value:n(page.visuals.length),note:'do relatório',accent:true},
    {label:'Cards',value:n(page.visuals.filter(v=>['card','cardVisual','multiRowCard'].includes(v.type)).length),note:'indicadores'},
    {label:'Tabelas',value:n(page.visuals.filter(v=>v.type==='tableEx'||v.type==='pivotTable').length),note:'detalhes'},
    {label:'Filtros',value:n(page.visuals.filter(v=>v.type==='slicer').length),note:'segmentações'},
    {label:'Snapshot',value:SNAPSHOT_ACCESS.availableFrom,note:'histórico liberado'},
  ]}/><VisualCatalog page={page}/></div>;
}

export function ModernBiPage({page,onNavigate}:{page:ReportPage;onNavigate:(id:string)=>void}) {
  void onNavigate;
  if(page.label==='Dashboard') return <DashboardPage page={page}/>;
  if(page.label==='Comercial') return <CommercialPage page={page}/>;
  if(page.label==='Financeiro') return <FinancePage page={page}/>;
  if(page.label==='Marketing'||page.label==='Marketing v2'||page.label==='Marketing_old') return <MarketingPage page={page}/>;
  if(page.label==='Produtividade') return <ProductivityPage page={page}/>;
  if(page.label==='Agenda') return <AgendaPage page={page}/>;
  if(page.label==='Detalhe dos Pipelines'||page.label==='detalhe venda') return <DetailPage page={page}/>;
  return <GenericPage page={page}/>;
}

export function detailPageId(label:'pipeline'|'sale') {
  return PBIX_REPORT.pages.find(page=>page.label===(label==='pipeline'?'Detalhe dos Pipelines':'detalhe venda'))?.id ?? null;
}
