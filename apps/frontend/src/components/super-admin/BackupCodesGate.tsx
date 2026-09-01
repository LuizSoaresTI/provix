'use client';

import { useState } from 'react';
import { Copy, Loader2, ShieldAlert } from 'lucide-react';

type Props = {
  codes: string[];
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  confirming?: boolean;
};

export default function BackupCodesGate({
  codes,
  title,
  confirmLabel,
  onConfirm,
  confirming = false,
}: Props) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codes.join('\n'));
    setCopied(true);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-codes-title"
        className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]"
      >
        <div className="mb-4 flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-500" />
          <div>
            <h2 id="backup-codes-title" className="text-lg font-semibold">
              {title}
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Estes 10 codigos aparecem uma unica vez. Guarde-os em um local
              seguro. Sem o autenticador, eles sao a unica forma de recuperar o
              acesso.
            </p>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {codes.map((code) => (
            <div
              key={code}
              className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-sm tracking-wider dark:border-gray-700 dark:bg-gray-900"
            >
              {code}
            </div>
          ))}
        </div>

        <button type="button" onClick={handleCopy} className="btn-neutral mb-4">
          <Copy size={16} />
          {copied ? 'Copiado' : 'Copiar todos'}
        </button>

        <label className="mb-4 flex cursor-pointer items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            className="mt-1"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
          />
          <span>Eu salvei esses codigos em um local seguro.</span>
        </label>

        <button
          type="button"
          onClick={onConfirm}
          disabled={!saved || confirming}
          className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
