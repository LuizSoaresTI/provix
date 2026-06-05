'use client';

interface StatusBadgeProps {
  status: string;
  labels?: Record<string, string>;
}

const statusConfig: Record<string, { bg: string; text: string; darkBg: string; darkText: string }> = {
  active:    { bg: '#dcfce7', text: '#166534', darkBg: '#14532d', darkText: '#86efac' },
  trial:     { bg: '#fef9c3', text: '#854d0e', darkBg: '#422006', darkText: '#fde047' },
  suspended: { bg: '#ffedd5', text: '#9a3412', darkBg: '#431407', darkText: '#fed7aa' },
  cancelled: { bg: '#f3f4f6', text: '#374151', darkBg: '#1f2937', darkText: '#9ca3af' },
  inactive:  { bg: '#f3f4f6', text: '#374151', darkBg: '#1f2937', darkText: '#9ca3af' },
  paid:      { bg: '#dcfce7', text: '#166534', darkBg: '#14532d', darkText: '#86efac' },
  pending:   { bg: '#fef9c3', text: '#854d0e', darkBg: '#422006', darkText: '#fde047' },
  overdue:   { bg: '#fee2e2', text: '#991b1b', darkBg: '#450a0a', darkText: '#fca5a5' },
  online:    { bg: '#dcfce7', text: '#166534', darkBg: '#14532d', darkText: '#86efac' },
  offline:   { bg: '#fee2e2', text: '#991b1b', darkBg: '#450a0a', darkText: '#fca5a5' },
};

const defaultLabels: Record<string, string> = {
  active: 'Ativo', trial: 'Trial', suspended: 'Suspenso',
  cancelled: 'Cancelado', inactive: 'Inativo', paid: 'Pago',
  pending: 'Pendente', overdue: 'Vencido', online: 'Online', offline: 'Offline',
};

export function StatusBadge({ status, labels }: StatusBadgeProps) {
  const config = statusConfig[status] ?? statusConfig['inactive'];
  const label = (labels?.[status] ?? defaultLabels[status] ?? status);

  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
      style={{ backgroundColor: config.bg, color: config.text }}
    >
      <span className="hidden dark:inline" style={{ color: config.darkText }}>{label}</span>
      <span className="dark:hidden">{label}</span>
    </span>
  );
}
