export const OCCURRENCE_CATEGORIES = [
  'financeiro',
  'sem_acesso',
  'acesso_lento',
  'alteracao_wifi',
  'retirada_equipamento',
] as const;

export const OCCURRENCE_SECTORS = [
  'atendimento',
  'financeiro',
  'suporte',
] as const;

export type OccurrenceCategory = (typeof OCCURRENCE_CATEGORIES)[number];
export type OccurrenceSector = (typeof OCCURRENCE_SECTORS)[number];
