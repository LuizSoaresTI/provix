'use client';

import { useState } from 'react';

export const MANUAL_PAY_METHODS = [
  { value: 'pix', label: 'PIX' },
  { value: 'dinheiro', label: 'Dinheiro/Loja' },
  { value: 'cartao', label: 'Cartao' },
  { value: 'boleto', label: 'Boleto' },
] as const;

export type ManualPayMethod = (typeof MANUAL_PAY_METHODS)[number]['value'];

type Props = {
  open: boolean;
  tituloLabel: string;
  fine?: number | string;
  interest?: number | string;
  total?: number | string;
  onClose: () => void;
  onConfirm: (paymentMethod: ManualPayMethod, removeInterest: boolean) => Promise<void>;
};

const fmtBRL = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0);

export default function ManualPayModal({
  open,
  tituloLabel,
  fine,
  interest,
  total,
  onClose,
  onConfirm,
}: Props) {
  const [method, setMethod] = useState<ManualPayMethod | ''>('');
  const [removeInterest, setRemoveInterest] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const multa = Number(fine ?? 0);
  const juros = Number(interest ?? 0);
  const encargos = +(multa + juros).toFixed(2);
  const totalAtual = Number(total ?? 0);
  const totalSemJuros = +(totalAtual - encargos).toFixed(2);

  const resetAndClose = () => {
    setMethod('');
    setRemoveInterest(false);
    onClose();
  };

  const handleConfirm = async () => {
    if (!method) {
      alert('Selecione a forma de pagamento');
      return;
    }
    setBusy(true);
    try {
      await onConfirm(method, removeInterest);
      resetAndClose();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro na baixa manual');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) resetAndClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="text-lg font-semibold">Baixa Manual</h3>
        <p className="mt-2 text-sm text-gray-500">{tituloLabel}</p>
        <p className="mt-1 text-xs text-gray-400">Selecione como o cliente pagou.</p>

        <label className="mt-4 mb-1 block text-sm font-medium">Forma de pagamento</label>
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as ManualPayMethod | '')}
          disabled={busy}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
        >
          <option value="">Selecione...</option>
          {MANUAL_PAY_METHODS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={removeInterest}
            onChange={(e) => setRemoveInterest(e.target.checked)}
            disabled={busy}
            className="mt-0.5"
          />
          <span>
            Remover Juros
            {encargos > 0 ? (
              <span className="mt-0.5 block text-xs text-gray-400">
                {removeInterest
                  ? `Juros ${fmtBRL(encargos)} removidos — receber ${fmtBRL(totalSemJuros)}`
                  : `Juros atuais ${fmtBRL(encargos)}`}
              </span>
            ) : (
              <span className="mt-0.5 block text-xs text-gray-400">
                Este titulo nao tem juros de atraso.
              </span>
            )}
          </span>
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || !method}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? 'Baixando...' : 'Confirmar baixa'}
          </button>
        </div>
      </div>
    </div>
  );
}
