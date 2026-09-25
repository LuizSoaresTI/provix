export const OS_REASONS = [
  'Instalação',
  'Corretiva',
  'Manutenção',
  'Mudança de Endereço',
  'Recolhimento',
  'Outros',
] as const;

export function resolveOsReason(reason?: string | null): string {
  const raw = String(reason || '').trim();
  if (!raw) return 'Corretiva';
  const needle = raw.toLocaleUpperCase('pt-BR');
  return OS_REASONS.find((item) => item.toLocaleUpperCase('pt-BR') === needle) || raw;
}
