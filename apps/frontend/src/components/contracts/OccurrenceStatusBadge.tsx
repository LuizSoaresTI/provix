const styles: Record<string, string> = {
  open: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400',
  in_progress: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400',
  closed: 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-400',
};

const labels: Record<string, string> = {
  open: 'Aberta',
  in_progress: 'Em andamento',
  closed: 'Fechada',
};

export default function OccurrenceStatusBadge({ status }: { status: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-600'}`}>
      {labels[status] || status}
    </span>
  );
}
