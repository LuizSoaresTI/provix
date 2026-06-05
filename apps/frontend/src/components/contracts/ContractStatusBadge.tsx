'use client';

const cfg: Record<string, { label: string; cls: string }> = {
  inactive: { label: 'Inativo', cls: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300' },
  active: { label: 'Ativo', cls: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' },
  suspended: { label: 'Suspenso', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300' },
  cancelled: { label: 'Cancelado', cls: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300' },
};

export default function ContractStatusBadge({ status }: { status: string }) {
  const c = cfg[status] || cfg.cancelled;
  return <span className={`px-2 py-1 rounded-full text-xs font-medium ${c.cls}`}>{c.label}</span>;
}
