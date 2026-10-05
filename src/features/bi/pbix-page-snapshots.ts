export const SNAPSHOT_ACCESS = {
  availableFrom: '01/09/2026',
  sourceCapturedAt: '05/10/2026',
  source: 'DashBoard Clínica Luck.pbix',
  mode: 'Histórico estático auditado',
  note: 'O painel expõe os recortes comprovados no PBIX. Linhas ou séries que não ficaram legíveis na extração são identificadas, nunca estimadas como se fossem fatos.',
} as const;

export type PersonPerformance = {
  name: string;
  leads?: number | null;
  scheduled?: number | null;
  realized?: number | null;
  sales?: number | null;
  revenue?: number | null;
  note?: string;
};

export const EXECUTIVE_SNAPSHOT = {
  period: '28/09/2026 a 29/09/2026',
  leads: 179,
  scheduled: 7,
  realized: 2,
  sales: 1,
  salesValue: 0,
  sellers: [
    { name: 'Raissa Silveira', realized: 2, sales: 1 },
  ] satisfies PersonPerformance[],
  sdrs: [
    { name: 'Raissa Silveira', leads: 1, scheduled: 5, realized: 2, sales: 1, note: 'O PBIX exibia 500% em reunião agendada neste recorte; a taxa é mantida como alerta de coorte.' },
    { name: 'Fernanda Cury', scheduled: 2 },
    { name: 'Sem SDR / demais linhas', leads: 178, note: 'O print concentra a maior parte dos leads em linhas sem identificação visível.' },
  ] satisfies PersonPerformance[],
  origin: [
    { name: 'Em branco', leads: 103 },
    { name: 'Tráfego Pago Meta', leads: 72 },
    { name: 'Instagram Orgânico', leads: 2 },
    { name: 'Outros visíveis', leads: 2 },
  ],
} as const;

export const COMMERCIAL_SELLERS = {
  period: '01/09/2026 a 17/09/2026 no print principal',
  totalRealized: 48,
  totalSales: 9,
  rows: [
    { name: 'Ana Clara Ribeiro', realized: 1, sales: 0 },
    { name: 'Andreza', realized: 1, sales: 0 },
    { name: 'Giovanna Alves', realized: 10, sales: 3 },
    { name: 'Guilherme Marques', realized: 1, sales: 0 },
    { name: 'Demais vendedoras / linhas fora do scroll', realized: 35, sales: 6, note: 'Residual calculado apenas para fechar o total exibido no PBIX.' },
  ] satisfies PersonPerformance[],
  online: [
    { name: 'Giovanna Alves', realized: 4, sales: 0 },
    { name: 'Layanne Silva', realized: 4, sales: 1 },
    { name: 'Malu Sousa', realized: 2, sales: 0 },
    { name: 'Maria Eduarda', realized: 2, sales: 0 },
    { name: 'Raissa Silveira', realized: 2, sales: 1 },
    { name: 'Demais linhas', realized: 2, sales: 0 },
  ] satisfies PersonPerformance[],
  presencial: [
    { name: 'Giovanna Alves', realized: 5, sales: 3 },
    { name: 'Layanne Silva', realized: 3, sales: 1 },
    { name: 'Malu Sousa', realized: 5, sales: 1 },
    { name: 'Maria Eduarda', realized: 1, sales: 0 },
    { name: 'Demais linhas', realized: 4, sales: 2, note: 'Residual do total Presencial 18/7; o scroll ocultava parte das linhas.' },
  ] satisfies PersonPerformance[],
} as const;

export const COMMERCIAL_SDR = {
  total: { leads: 645, scheduled: 283, realized: 48, sales: 9 },
  rows: [
    { name: 'Giovanna Alves', leads: 0, scheduled: 1, realized: 1, sales: 1 },
    { name: 'Raissa Silveira', leads: 35, scheduled: 1, realized: 1, sales: 1 },
    { name: 'Sem SDR', leads: 521, scheduled: 54, realized: 17, sales: 4, note: 'Linha sem identificação no PBIX.' },
    { name: 'Maria Eduarda', leads: 2, scheduled: 6, realized: 6, sales: 1, note: 'O PBIX exibia 300% de agendamento: indicador mantido como inconsistência visível.' },
    { name: 'Demais SDRs / linhas fora do scroll', leads: 87, scheduled: 221, realized: 23, sales: 2, note: 'Residual calculado para fechar os totais do visual, sem atribuir identidade a quem não ficou visível.' },
  ] satisfies PersonPerformance[],
  nutrition: [
    { name: 'Fernanda Cury', scheduled: 93, realized: 18, note: '75 não compareceram · 19,4% comparecimento' },
    { name: 'Sarah Haddad', scheduled: 93, realized: 1, note: '92 não compareceram · 1,1% comparecimento' },
    { name: 'Sem identificação', scheduled: 54, realized: 17, note: '37 não compareceram · 31,5% comparecimento' },
    { name: 'Sara Ketlen', scheduled: 25, realized: 0, note: '25 não compareceram · 100% no-show' },
    { name: 'Outra linha sem identificação', scheduled: 8, realized: 4, note: '4 não compareceram · 50% comparecimento' },
  ] satisfies PersonPerformance[],
} as const;

export const COMMERCIAL_VISIBLE_SALES = [
  { client: 'CYNARA DO CARMO MICLOS DE CARVALHO', seller: 'Giovanna Alves', closedAt: '09/09/2026', mode: 'Presencial', value: 35250, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'FLÁVIA ANGÉLICA', seller: 'Raissa Silveira', closedAt: '15/09/2026', mode: 'Presencial', value: 21150, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'JENNIFER LOBO DE SENA', seller: 'Giovanna Alves', closedAt: '04/09/2026', mode: 'Presencial', value: 45500, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'JOSILENE VIDAL DOS SANTOS', seller: 'Layanne Silva', closedAt: '07/09/2026', mode: 'Online', value: 23850, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'KAROLINE ROCHA', seller: 'Raissa Silveira', closedAt: '14/09/2026', mode: 'Presencial', value: 33480, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'LETICIA PARENTE DE OLIVEIRA ANDRADE', seller: 'Layanne Silva', closedAt: '01/09/2026', mode: 'Presencial', value: 25000, origin: 'INSTAGRAM ORGÂNICO' },
  { client: 'MARIA GABRIELA RODRIGUES MARTINS', seller: 'Giovanna Alves', closedAt: '03/09/2026', mode: 'Presencial', value: 28620, origin: 'INSTAGRAM ORGÂNICO' },
] as const;

export const MARKETING_SNAPSHOT = {
  period: '01/09/2026 a 30/09/2026',
  leads: 1555,
  scheduled: 123,
  realized: 61,
  sales: 11,
  revenue: 249620,
  ticket: 22693,
  investment: 7605.74,
  origins: [
    { name: 'Não informado', leads: 988, scheduled: 34, realized: 21, sales: 0, investment: 0, note: '' },
    { name: 'Indicação', leads: 16, scheduled: 12, realized: 4, sales: 1, investment: 0, note: '' },
    { name: 'Influencer', leads: 4, scheduled: 3, realized: 1, sales: 0, investment: 0, note: '' },
    { name: 'Instagram Orgânico', leads: 98, scheduled: 55, realized: 21, sales: 10, investment: 0, note: '' },
    { name: 'Tráfego Pago Google', leads: 7, scheduled: 2, realized: 4, sales: 0, investment: 0, note: '200% de reunião realizada no PBIX; requer análise de coorte/data.' },
    { name: 'Tráfego Pago Meta', leads: 442, scheduled: 16, realized: 10, sales: 0, investment: 7605.74, note: '' },
  ],
  sdrs: [
    { name: 'Raissa Silveira', leads: 138, scheduled: 28, realized: 3, sales: 2 },
    { name: 'Maria Eduarda', leads: 2, scheduled: 5, realized: 6, sales: 1, note: 'O PBIX exibia 250% em agendamento e 120% em reunião realizada.' },
    { name: 'Fernanda Cury', leads: 132, scheduled: 49, realized: 19, sales: 2 },
    { name: 'Sem SDR', leads: 25, scheduled: 4, realized: 4, sales: 0 },
    { name: 'Demais linhas / SDRs', leads: 1258, scheduled: 37, realized: 29, sales: 6, note: 'Residual dos totais do visual para não inventar identificação.' },
  ] satisfies PersonPerformance[],
  presencialSellers: [
    { name: 'Cristiane', realized: 1, sales: 0 },
    { name: 'Maria Eduarda', realized: 1, sales: 0 },
    { name: 'Rayssa', realized: 5, sales: 0 },
    { name: 'Thais Sousa', realized: 1, sales: 0 },
    { name: 'Malu Sousa', realized: 5, sales: 1 },
    { name: 'Layanne Silva', realized: 3, sales: 1 },
    { name: 'Giovanna Alves', realized: 5, sales: 3 },
    { name: 'Demais linhas', realized: 4, sales: 4, note: 'Residual do total exibido: 25 reuniões e 9 vendas.' },
  ] satisfies PersonPerformance[],
} as const;

export const FINANCE_SNAPSHOT = {
  period: '01/09/2026 a 30/09/2026',
  received: 269500.19,
  receivable: 25641.56,
  overdue: 147907.08,
  collection: 78130.95,
  receivedClients: 291,
  dueClients: 35,
  overdueClients: 191,
  collectionClients: 84,
  roi: null,
  aging: [
    { label: 'Até 15 dias', value: 56806.48 },
    { label: '16 a 30 dias', value: 9129.46 },
    { label: '31 a 60 dias', value: 5766.59 },
    { label: '61 a 90 dias', value: 991.97 },
    { label: 'Acima de 90 dias', value: 762.50 },
  ],
  surgeryPayable: 50000,
  surgeryRows: [
    { date: '03/09/2026', description: 'Pagt cirurgia cliente', value: 20000 },
    { date: '07/09/2026', description: 'Pagt cirurgia cliente', value: 20000 },
    { date: '17/09/2026', description: 'Pagt cirurgia cliente', value: 10000 },
  ],
  health: {
    salesQty: 11,
    salesValue: 249620,
    devalorQty: 5,
    devalorValue: 65700,
    balanceQty: 11,
    balanceValue: 249620,
  },
  portfolio: {
    activeQty: 404,
    activeValue: 5343181.45,
    salesQty: 11,
    salesValue: 249620,
    voucherQty: 87,
    voucherValue: 2441260,
    totalQty: 502,
    totalValue: 8034061.45,
  },
} as const;

export const PRODUCTIVITY_SNAPSHOT = {
  period: '27/08/2026 a 31/08/2026',
  leads: 221,
  scheduled: null,
  realized: 49,
  sales: 4,
  soldValue: 162850,
  sdrs: [
    { name: 'Sem SDR', leads: 204, realized: null, note: '92,3% dos leads. O PBIX repetia 49 reuniões em várias linhas; não atribuímos esse total a pessoas.' },
    { name: 'Fernanda Cury', leads: 10, realized: null, note: 'O PBIX mostrava 49 reuniões repetidas na linha; valor individual descartado.' },
    { name: 'Maria Eduarda', leads: 7, realized: null, note: 'O PBIX mostrava 49 reuniões repetidas na linha; valor individual descartado.' },
  ] satisfies PersonPerformance[],
  sellers: [
    { name: 'Rayssa', realized: 2, sales: 0, revenue: 0 },
    { name: 'Layanne Silva', realized: 1, sales: 0, revenue: 0 },
    { name: 'Giovanna Alves', realized: 1, sales: 3, revenue: 98800 },
    { name: 'Cristiane', realized: 2, sales: 0, revenue: 0 },
    { name: 'Sem vendedora', realized: 43, sales: 1, revenue: 64050, note: '87,8% das reuniões e uma venda ficaram sem vendedora no visual auditado.' },
  ] satisfies PersonPerformance[],
} as const;

export const AGENDA_SNAPSHOT = {
  period: 'Setembro/2026',
  focusDate: '29/09/2026',
  appointmentsToday: 2,
  confirmedToday: 2,
  noReturnToday: 0,
  rescheduledToday: 0,
  waitingToday: 0,
  monthEvents: 100,
  totalEvents: 417,
  todayRows: [
    { title: 'AGENDA FECHADA', owner: 'Vendas Águas Claras', status: 'Confirmado' },
    { title: 'FECHAMENTO LOJA', owner: 'Gerente Talita', status: 'Confirmado' },
  ],
  calendars: ['Vendas Águas Claras','Vendas DF Plaza','Cirurgia Programada','Gerente Talita','Marketing Sra Luck','Outros'],
} as const;
