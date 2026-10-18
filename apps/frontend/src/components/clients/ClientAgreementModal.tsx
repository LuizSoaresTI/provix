'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatDateBr } from '@/lib/format-date';

export type AgreementInvoice = {
  id: string | number;
  contract_id: string | number;
  reference_month?: string;
  amount: number | string;
  fine?: number | string;
  interest?: number | string;
  total: number | string;
  due_date: string;
  status: string;
  plan_name?: string;
};

type Props = {
  invoices: AgreementInvoice[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    contractId: number;
    invoiceIds: number[];
    amount: number;
    dueDate: string;
    notes?: string;
  }) => void;
};

const fmt = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0);

const MESES_REF = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function fmtRefMonth(ref?: string) {
  if (!ref) return '—';
  const [y, m] = ref.slice(0, 7).split('-');
  const idx = parseInt(m, 10) - 1;
  return idx >= 0 && idx < 12 ? `${MESES_REF[idx]}/${y}` : ref.slice(0, 7);
}

export function ClientAgreementModal({ invoices, saving, onClose, onSubmit }: Props) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(invoices.map((inv) => String(inv.id))));
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setSelected(new Set(invoices.map((inv) => String(inv.id))));
  }, [invoices]);

  const chosen = useMemo(
    () => invoices.filter((inv) => selected.has(String(inv.id))),
    [invoices, selected],
  );
  const sumAmount = chosen.reduce((acc, inv) => acc + Number(inv.amount || 0), 0);
  const sumTotal = chosen.reduce((acc, inv) => acc + Number(inv.total || inv.amount || 0), 0);

  const toggle = (id: string | number) => {
    setSelected((current) => {
      const next = new Set(current);
      const key = String(id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const submit = () => {
    const amountValue = Number(amount);
    if (!chosen.length) {
      alert('Selecione ao menos um titulo atrasado.');
      return;
    }
    const contractId = String(chosen[0].contract_id);
    if (chosen.some((inv) => String(inv.contract_id) !== contractId)) {
      alert('Os titulos do acordo precisam ser do mesmo contrato.');
      return;
    }
    if (!amount || Number.isNaN(amountValue) || amountValue <= 0) {
      alert('Informe o valor (R$) do acordo.');
      return;
    }
    if (!dueDate) {
      alert('Informe o vencimento.');
      return;
    }
    onSubmit({
      contractId: Number(contractId),
      invoiceIds: chosen.map((inv) => Number(inv.id)),
      amount: amountValue,
      dueDate,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 text-lg font-semibold">Acordo</h3>
        <p className="mb-4 text-xs text-gray-500">
          O valor e o vencimento sao informados como no boleto avulso. Ao gerar, os titulos
          atrasados selecionados sao cancelados e passa a valer so o titulo do acordo.
        </p>

        {invoices.length === 0 ? (
          <p className="rounded-lg border border-gray-200 px-3 py-4 text-sm text-gray-500 dark:border-gray-700">
            Nenhum titulo atrasado neste cliente.
          </p>
        ) : (
          <div className="mb-4 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
            {invoices.map((inv) => (
              <label
                key={inv.id}
                className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0 dark:border-gray-800"
              >
                <input
                  type="checkbox"
                  checked={selected.has(String(inv.id))}
                  onChange={() => toggle(inv.id)}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{fmtRefMonth(inv.reference_month)}</span>
                  <span className="ml-2 text-gray-500">
                    venc. {formatDateBr(inv.due_date)} · contrato {inv.contract_id}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block">{fmt(inv.total || inv.amount)}</span>
                  <span className="block text-xs text-gray-500">original {fmt(inv.amount)}</span>
                </span>
              </label>
            ))}
          </div>
        )}

        <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
          Selecionados: {chosen.length}. Soma original {fmt(sumAmount)}. Com juros e multa {fmt(sumTotal)}.
        </p>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Valor do acordo (R$) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Vencimento *</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Observacoes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
            />
          </div>
        </div>

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || invoices.length === 0}
            onClick={submit}
            className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Gerar acordo
          </button>
        </div>
      </div>
    </div>
  );
}
