'use client';

import { formatDateBr } from '@/lib/format-date';

type Props = {
  promisedDate: string;
  onCancel?: () => void;
  cancelDisabled?: boolean;
};

const fmtDate = (d: string) => formatDateBr(d);

export default function PaymentPromiseBadge({ promisedDate, onCancel, cancelDisabled }: Props) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
      Em Promessa — {fmtDate(promisedDate)}
      {onCancel && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
          disabled={cancelDisabled}
          className="ml-0.5 underline hover:text-amber-950 disabled:opacity-50 dark:hover:text-amber-100"
          title="Cancelar promessa"
        >
          cancelar
        </button>
      )}
    </span>
  );
}
