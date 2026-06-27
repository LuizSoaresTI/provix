'use client';

const STATUS_MAP: Record<string, { label: string; className: string }> = {
  pendente: { label: 'Pendente', className: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400' },
  pendente_aprovacao: { label: 'Aguardando Aprovação', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400' },
  autorizada: { label: 'Autorizada', className: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' },
  rejeitada: { label: 'Rejeitada', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' },
  cancelada: { label: 'Cancelada', className: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' },
  substituida: { label: 'Substituida', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400' },
};

export function NfcomStatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status] ?? { label: status, className: 'bg-gray-100 text-gray-600' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${s.className}`}>
      {s.label}
    </span>
  );
}
