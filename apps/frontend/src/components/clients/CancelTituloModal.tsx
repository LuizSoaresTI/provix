'use client';

import { useState } from 'react';

type Props = {
  open: boolean;
  tituloLabel: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
};

const MOTIVOS = [
  'Titulo gerado em duplicidade',
  'Alteracao de plano / valor',
  'Erro na emissao',
  'Acordo com o cliente',
  'Outro',
];

export default function CancelTituloModal({ open, tituloLabel, onClose, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleConfirm = async () => {
    const finalReason =
      reason === 'Outro' ? customReason.trim() : reason.trim() || customReason.trim();
    if (!finalReason) {
      alert('Informe o motivo do cancelamento');
      return;
    }
    setBusy(true);
    try {
      await onConfirm(finalReason);
      setReason('');
      setCustomReason('');
      onClose();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao cancelar titulo');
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
        <h3 className="text-lg font-semibold">Cancelar Titulo(s)</h3>
        <p className="mt-2 text-sm text-gray-500">
          {tituloLabel}
        </p>
        <p className="mt-1 text-xs text-gray-400">
          O(s) titulo(s) sera(ao) cancelado(s) no sistema. Se houver cobranca no portador
          (Sicoob, Efi, etc.), o cancelamento no banco sera solicitado automaticamente.
        </p>

        <div className="mt-4 space-y-2">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Motivo do cancelamento
          </label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 [color-scheme:light] dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100 dark:[color-scheme:dark]"
          >
            <option value="">Selecione...</option>
            {MOTIVOS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {reason === 'Outro' && (
            <textarea
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Descreva o motivo..."
              rows={3}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 [color-scheme:light] dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100 dark:[color-scheme:dark]"
            />
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {busy ? 'Cancelando...' : 'Confirmar Cancelamento'}
          </button>
        </div>
      </div>
    </div>
  );
}
