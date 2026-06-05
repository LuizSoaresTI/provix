'use client';
const cfg: Record<string, { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300' },
  em_andamento: { label: 'Em andamento', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300' },
  concluida: { label: 'Concluída', cls: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' },
  cancelada: { label: 'Cancelada', cls: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300' },
};
export default function ServiceOrderStatusBadge({ status }: { status: string }) {
  const c = cfg[status] || cfg.cancelada;
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.cls}`}>{c.label}</span>;
}
