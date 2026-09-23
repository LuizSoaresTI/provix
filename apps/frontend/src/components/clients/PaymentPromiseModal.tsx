'use client';

import { useEffect, useState } from 'react';
import { formatDateBr } from '@/lib/format-date';

type InvoiceInfo = {
  id: string | number;
  total?: number | string;
  amount?: number | string;
  due_date?: string;
};

type Props = {
  open: boolean;
  invoice: InvoiceInfo | null;
  onClose: () => void;
  onConfirm: (promisedDate: string) => Promise<void>;
  promiseMaxDays: number;
};

const fmt = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);

const fmtDate = (d?: string) => formatDateBr(d);

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PaymentPromiseModal({
  open,
  invoice,
  onClose,
  onConfirm,
  promiseMaxDays,
}: Props) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDate = formatLocalDate(tomorrow);

  const maxDateObj = new Date();
  maxDateObj.setDate(maxDateObj.getDate() + promiseMaxDays);
  const maxDate = formatLocalDate(maxDateObj);

  const defaultDate = minDate > maxDate ? maxDate : minDate;

  const [promisedDate, setPromisedDate] = useState(defaultDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPromisedDate(defaultDate);
      setError('');
      setBusy(false);
    }
  }, [open, defaultDate, invoice?.id]);

  if (!open || !invoice) return null;

  const handleConfirm = async () => {
    if (!promisedDate) {
      setError('Informe a data prometida');
      return;
    }
    if (promisedDate < minDate) {
      setError('A data prometida deve ser a partir de amanha');
      return;
    }
    if (promisedDate > maxDate) {
      setError(`A data prometida nao pode ultrapassar ${promiseMaxDays} dias a partir de hoje`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onConfirm(promisedDate);
      onClose();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string | string[] } } };
      const msg = apiErr.response?.data?.message;
      setError(Array.isArray(msg) ? msg.join(', ') : msg || 'Erro ao registrar promessa');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="text-lg font-semibold">Promessa de Pagamento</h3>

        <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-900/50">
          <p>
            <span className="text-gray-500">Titulo:</span>{' '}
            <span className="font-medium">#{invoice.id}</span>
          </p>
          <p className="mt-1">
            <span className="text-gray-500">Valor:</span>{' '}
            <span className="font-medium">{fmt(invoice.total || invoice.amount || 0)}</span>
          </p>
          <p className="mt-1">
            <span className="text-gray-500">Vencimento original:</span>{' '}
            <span className="font-medium">{fmtDate(invoice.due_date)}</span>
          </p>
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
            Data prometida de pagamento
          </label>
          <input
            type="date"
            value={promisedDate}
            min={minDate}
            max={maxDate}
            onChange={(e) => {
              setPromisedDate(e.target.value);
              setError('');
            }}
            className="w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
          />
          <p className="mt-1 text-xs text-gray-400">
            Entre {fmtDate(minDate)} e {fmtDate(maxDate)} (max. {promiseMaxDays} dias)
          </p>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {busy ? 'Salvando...' : 'Confirmar Promessa'}
          </button>
        </div>
      </div>
    </div>
  );
}
