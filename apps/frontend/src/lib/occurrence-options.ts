export const OCCURRENCE_CATEGORIES = [
  { value: 'financeiro', label: 'Financeiro' },
  { value: 'sem_acesso', label: 'Sem acesso' },
  { value: 'acesso_lento', label: 'Acesso lento' },
  { value: 'alteracao_wifi', label: 'Alteração do Wifi' },
  { value: 'retirada_equipamento', label: 'Retirada de Equipamento' },
] as const;

export const OCCURRENCE_SECTORS = [
  { value: 'atendimento', label: 'Atendimento' },
  { value: 'financeiro', label: 'Financeiro' },
  { value: 'suporte', label: 'Suporte' },
] as const;

export function occurrenceCategoryLabel(value?: string | null): string {
  return OCCURRENCE_CATEGORIES.find((item) => item.value === value)?.label || '';
}

export function occurrenceSectorLabel(value?: string | null): string {
  return OCCURRENCE_SECTORS.find((item) => item.value === value)?.label || '';
}
