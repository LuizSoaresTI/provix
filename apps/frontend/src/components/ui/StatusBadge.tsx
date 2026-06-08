'use client';

interface StatusBadgeProps {
  status: string;
  labels?: Record<string, string>;
}

const statusClassMap: Record<string, string> = {
  active: 'provix-badge-success',
  trial: 'provix-badge-warning',
  suspended: 'provix-badge-orange',
  cancelled: 'provix-badge-danger',
  inactive: 'provix-badge-neutral',
  paid: 'provix-badge-success',
  pending: 'provix-badge-warning',
  overdue: 'provix-badge-danger',
  online: 'provix-badge-success',
  offline: 'provix-badge-danger',
  open: 'provix-badge-warning',
  in_progress: 'provix-badge-orange',
  closed: 'provix-badge-neutral',
  resolved: 'provix-badge-success',
  waiting: 'provix-badge-warning',
  presential: 'provix-badge-orange',
  remote: 'provix-badge-warning',
  aberta: 'provix-badge-warning',
  em_andamento: 'provix-badge-orange',
  concluida: 'provix-badge-success',
  cancelada: 'provix-badge-danger',
};

const defaultLabels: Record<string, string> = {
  active: 'Ativo',
  trial: 'Trial',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
  inactive: 'Inativo',
  paid: 'Pago',
  pending: 'Pendente',
  overdue: 'Vencido',
  online: 'Online',
  offline: 'Offline',
  open: 'Aberta',
  in_progress: 'Em andamento',
  closed: 'Fechada',
  resolved: 'Resolvida',
  waiting: 'Aguardando',
  presential: 'Presencial',
  remote: 'Remoto',
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  concluida: 'Concluida',
  cancelada: 'Cancelada',
};

export function StatusBadge({ status, labels }: StatusBadgeProps) {
  const cls = statusClassMap[status] ?? 'provix-badge-neutral';
  const label = labels?.[status] ?? defaultLabels[status] ?? status;

  return <span className={`provix-badge ${cls}`}>{label}</span>;
}
