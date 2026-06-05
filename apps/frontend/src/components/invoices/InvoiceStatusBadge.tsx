'use client';
const cfg: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300' },
  paid: { label: 'Pago', cls: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' },
  overdue: { label: 'Vencido', cls: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300' },
  cancelled: { label: 'Cancelado', cls: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300' },
};
export default function InvoiceStatusBadge({ status }: { status: string }) {
  const c = cfg[status] || cfg.cancelled;
  return <span className={`px-2 py-1 rounded-full text-xs font-medium ${c.cls}`}>{c.label}</span>;
}
