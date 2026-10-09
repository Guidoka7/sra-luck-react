export interface PbixHistoryStat {
  label: string;
  value: string;
  source: string;
}

export interface HistoricalMetricValue {
  display: string;
  value: number;
  kind: 'number' | 'percent' | 'currency';
  note: string;
}

export interface CommercialStagePoint {
  label: string;
  value: number;
}

export interface CommercialTypeBreakdown {
  label: string;
  scheduled: number;
  realized: number;
  sales: number;
}

export const PBIX_HISTORY = {
  fileName: 'DashBoard Clínica Luck.pbix',
  capturedLabel: '05/10/2026',
  modeLabel: 'Snapshot histórico',
  autoRefresh: false,
  model: {
    tables: 74,
    measures: 315,
    powerQueries: 23,
  },
} as const;

export const COMMERCIAL_CAPTURE = {
  capturedAt: '29/09/2026',
  periodLabel: 'Recorte exibido no PBIX; o filtro de período original não ficou preservado na extração',
  leads: 645,
  scheduled: 283,
  realized: 48,
  sales: 9,
  salesValue: 241470,
  funnel: [
    { label: 'Leads', value: 645 },
    { label: 'Reuniões agendadas', value: 283 },
    { label: 'Reuniões realizadas', value: 48 },
    { label: 'Vendas', value: 9 },
  ] satisfies CommercialStagePoint[],
  byType: [
    { label: 'Presencial', scheduled: 63, realized: 18, sales: 7 },
    { label: 'Online', scheduled: 76, realized: 16, sales: 2 },
    { label: 'Outros / sem classificação', scheduled: 144, realized: 14, sales: 0 },
  ] satisfies CommercialTypeBreakdown[],
} as const;

const commercialNote = `PBIX Comercial · recorte capturado em ${COMMERCIAL_CAPTURE.capturedAt}`;
const pct = (num: number, den: number) => den ? (num / den) * 100 : 0;
const brPercent = (value: number) => `${value.toFixed(1).replace('.', ',')}%`;
const brMoney = (value: number) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const commercialMetrics: Record<string, HistoricalMetricValue> = {
  'Conversão por Vendedor': { display: brPercent(pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.realized)), value: pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.realized), kind: 'percent', note: commercialNote },
  '% Conversão': { display: brPercent(pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.realized)), value: pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.realized), kind: 'percent', note: commercialNote },
  'Quantidade de Vendas': { display: String(COMMERCIAL_CAPTURE.sales), value: COMMERCIAL_CAPTURE.sales, kind: 'number', note: commercialNote },
  'Leads': { display: String(COMMERCIAL_CAPTURE.leads), value: COMMERCIAL_CAPTURE.leads, kind: 'number', note: commercialNote },
  'Leads (Entradas no RD Marketing)': { display: String(COMMERCIAL_CAPTURE.leads), value: COMMERCIAL_CAPTURE.leads, kind: 'number', note: commercialNote },
  'Leads Qualificados (Reunião Agendada)': { display: String(COMMERCIAL_CAPTURE.scheduled), value: COMMERCIAL_CAPTURE.scheduled, kind: 'number', note: commercialNote },
  'Leads Qualificados (Reunião de Vendas)': { display: String(COMMERCIAL_CAPTURE.scheduled), value: COMMERCIAL_CAPTURE.scheduled, kind: 'number', note: commercialNote },
  'Oportunidade (Reunião Realizada)': { display: String(COMMERCIAL_CAPTURE.realized), value: COMMERCIAL_CAPTURE.realized, kind: 'number', note: commercialNote },
  'Valor Venda': { display: brMoney(COMMERCIAL_CAPTURE.salesValue), value: COMMERCIAL_CAPTURE.salesValue, kind: 'currency', note: commercialNote },
  '% Reunião Realizada': { display: brPercent(pct(COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled)), value: pct(COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled), kind: 'percent', note: commercialNote },
  '% Comparecimento': { display: brPercent(pct(COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled)), value: pct(COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled), kind: 'percent', note: commercialNote },
  '% Reunião de Vendas': { display: brPercent(pct(COMMERCIAL_CAPTURE.scheduled, COMMERCIAL_CAPTURE.leads)), value: pct(COMMERCIAL_CAPTURE.scheduled, COMMERCIAL_CAPTURE.leads), kind: 'percent', note: commercialNote },
  '%Total Vendas': { display: brPercent(pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.leads)), value: pct(COMMERCIAL_CAPTURE.sales, COMMERCIAL_CAPTURE.leads), kind: 'percent', note: commercialNote },
  'Não Compareceu': { display: String(COMMERCIAL_CAPTURE.scheduled - COMMERCIAL_CAPTURE.realized), value: COMMERCIAL_CAPTURE.scheduled - COMMERCIAL_CAPTURE.realized, kind: 'number', note: commercialNote },
  '% No-Show': { display: brPercent(pct(COMMERCIAL_CAPTURE.scheduled - COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled)), value: pct(COMMERCIAL_CAPTURE.scheduled - COMMERCIAL_CAPTURE.realized, COMMERCIAL_CAPTURE.scheduled), kind: 'percent', note: commercialNote },
  'Qtd Vendas - Presencial': { display: '7', value: 7, kind: 'number', note: commercialNote },
  'Qtd Vendas - Online': { display: '2', value: 2, kind: 'number', note: commercialNote },
  'Oportunidade (Reunião Realizada) - Presencial': { display: '18', value: 18, kind: 'number', note: commercialNote },
  'Oportunidade (Reunião Realizada) - Online': { display: '16', value: 16, kind: 'number', note: commercialNote },
  'Leads Qualificados (Reunião de Vendas) - Presencial': { display: '63', value: 63, kind: 'number', note: commercialNote },
  'Leads Qualificados (Reunião de Vendas) - Online': { display: '76', value: 76, kind: 'number', note: commercialNote },
  '% Conversão Presencial': { display: brPercent(pct(7,18)), value: pct(7,18), kind: 'percent', note: commercialNote },
  '% Conversão Online': { display: brPercent(pct(2,16)), value: pct(2,16), kind: 'percent', note: commercialNote },
  '% Reunião Realizada Presencial': { display: brPercent(pct(18,63)), value: pct(18,63), kind: 'percent', note: commercialNote },
  '% Reunião Realizada Online': { display: brPercent(pct(16,76)), value: pct(16,76), kind: 'percent', note: commercialNote },
  '%Share Venda Presencial': { display: brPercent(pct(7,9)), value: pct(7,9), kind: 'percent', note: commercialNote },
  '%Share Venda Online': { display: brPercent(pct(2,9)), value: pct(2,9), kind: 'percent', note: commercialNote },
  '%Share Reuniao Realizada Presencial': { display: brPercent(pct(18,48)), value: pct(18,48), kind: 'percent', note: commercialNote },
  '%Share Reuniao Realizada Online': { display: brPercent(pct(16,48)), value: pct(16,48), kind: 'percent', note: commercialNote },
  '%Share Reuniao Agendada Presencial': { display: brPercent(pct(63,283)), value: pct(63,283), kind: 'percent', note: commercialNote },
  '%Share Reuniao Agendada Online': { display: brPercent(pct(76,283)), value: pct(76,283), kind: 'percent', note: commercialNote },
  'Ticket Médio': { display: brMoney(COMMERCIAL_CAPTURE.salesValue / COMMERCIAL_CAPTURE.sales), value: COMMERCIAL_CAPTURE.salesValue / COMMERCIAL_CAPTURE.sales, kind: 'currency', note: commercialNote },
};

const PAGE_STATS: Record<string, PbixHistoryStat[]> = {
  Dashboard: [
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
    { label: 'Leads', value: '12.770', source: 'bronze_leads' },
    { label: 'Agenda', value: '363', source: 'Agenda' },
  ],
  Comercial: [
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
    { label: 'Leads', value: '12.770', source: 'bronze_leads' },
    { label: 'Conversas', value: '39.273', source: 'bronze_conversas' },
  ],
  'Detalhe dos Pipelines': [
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
    { label: 'Leads', value: '12.770', source: 'bronze_leads' },
  ],
  Financeiro: [
    { label: 'Recebimentos', value: '53.913', source: 'bronze_recebimentos' },
    { label: 'Pagamentos', value: '20.477', source: 'pagamentos' },
    { label: 'Monest pagos', value: '1.250', source: 'df_Monest_Pagos' },
    { label: 'Em cobrança', value: '93', source: 'df_Monest_EmCobranca' },
  ],
  'Marketing v2': [
    { label: 'Leads', value: '12.770', source: 'bronze_leads' },
    { label: 'Registros de anúncios', value: '2.838', source: 'histórico do PBIX' },
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
  ],
  'detalhe venda': [
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
    { label: 'Leads', value: '12.770', source: 'bronze_leads' },
  ],
  Agenda: [
    { label: 'Eventos', value: '363', source: 'Agenda' },
  ],
  Produtividade: [
    { label: 'Atividades', value: '21.927', source: 'atividades' },
    { label: 'Tarefas', value: '25.646', source: 'bronze_tarefas' },
    { label: 'Conversas', value: '39.273', source: 'bronze_conversas' },
  ],
};

export function historyStatsForPage(pageLabel: string): PbixHistoryStat[] {
  return PAGE_STATS[pageLabel] ?? [
    { label: 'Negociações', value: '25.838', source: 'bronze_deals' },
  ];
}

export function historicalMetricFor(pageLabel: string, title: string): HistoricalMetricValue | null {
  if (pageLabel !== 'Comercial') return null;
  return commercialMetrics[title] ?? null;
}
