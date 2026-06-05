'use client';

const statusConfig: Record<string, { label: string; className: string }> = {
  trial: { label: 'Trial', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300' },
  active: { label: 'Ativo', className: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' },
  suspended: { label: 'Suspenso', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300' },
  cancelled: { label: 'Cancelado', className: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300' },
};

export default function ProviderStatusBadge({ status }: { status: string }) {
  const config = statusConfig[status] || statusConfig.cancelled;
  return (
    <span className={`px-2 py-1 rounded-full text-xs font-medium ${config.className}`}>
      {config.label}
    </span>
  );
}
