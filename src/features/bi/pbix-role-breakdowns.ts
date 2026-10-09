export interface SellerBreakdownRow {
  name: string;
  negotiations: number;
}

export const SELLER_AUXILIARY_CAPTURE = {
  periodLabel: '01/10/2026 a 02/10/2026',
  sourceLabel: 'DashBoard Clínica Luck (1).pbix',
  totalNegotiations: 24,
  totalSellers: 9,
  note: 'A data usada neste indicador vinha da atualização do cadastro e não comprova a data real da reunião.',
  sellers: [
    { name: 'Thais Sousa', negotiations: 8 },
    { name: 'Ana Clara Ribeiro', negotiations: 3 },
    { name: 'Fernanda Cury', negotiations: 3 },
    { name: 'Guilherme Marques', negotiations: 2 },
    { name: 'Manuela Lima', negotiations: 2 },
    { name: 'Raissa', negotiations: 2 },
    { name: 'Rayssa', negotiations: 2 },
    { name: 'Debieni Belizi', negotiations: 1 },
    { name: 'Layanne Silva', negotiations: 1 },
  ] satisfies SellerBreakdownRow[],
} as const;

export const PBIX_SDR_ROSTER = [
  'Fernanda Cury',
  'Raissa Silveira',
  'Maria Eduarda',
  'Malu Sousa',
  'Amanda Evangelista',
  'Giovanna Alves',
  'Rayssa',
  'Rayssa Lustosa',
  'Andreza',
  'Bruna Moreira',
  'Cristiane',
  'Wiviny',
  'Sarah Haddad',
  'Sara ketlen',
] as const;

export const SDR_QUALITY_CAPTURE = {
  capturedAt: '29/09/2026',
  leads: 221,
  leadsWithSdr: 17,
  leadsWithoutSdr: 204,
  meetings: 49,
  meetingsWithSeller: 6,
  meetingsWithoutSeller: 43,
  sales: 4,
  salesWithSeller: 3,
  salesWithoutSeller: 1,
  note: 'Recorte de auditoria visual do PBIX. Serve para evidenciar atribuição; não substitui a tabela individual de performance por SDR.',
} as const;
