export interface PbixHistoryStat {
  label: string;
  value: string;
  source: string;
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
