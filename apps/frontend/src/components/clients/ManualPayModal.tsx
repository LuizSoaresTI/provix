'use client';

import { useState } from 'react';

export const MANUAL_PAY_METHODS = [
  { value: 'pix', label: 'PIX' },
  { value: 'dinheiro', label: 'Dinheiro/Loja' },
  { value: 'cartao', label: 'Cartao' },
  { value: 'boleto', label: 'Boleto' },
] as const;

export type ManualPayMethod = (typeof MANUAL_PAY_METHODS)[number]['value'];

export type ManualPaySplit = {
  cashAmount: number;
  otherMethod: Exclude<ManualPayMethod, 'dinheiro'>;
  otherAmount: number;
};

type Props = {
  open: boolean;
  tituloLabel: string;
  fine?: number | string;
  interest?: number | string;
  total?: number | string;
  onClose: () => void;
  onConfirm: (
    paymentMethod: ManualPayMethod,
    removeInterest: boolean,
    split?: ManualPaySplit,
  ) => Promise<void>;
};

const fmtBRL = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0);

const OTHER_METHODS = MANUAL_PAY_METHODS.filter((opt) => opt.value !== 'dinheiro');

function toCents(value: number) {
  return Math.round(value * 100);
}

function parseMoney(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s/g, '');
  if (!trimmed) return null;
  const normalized = trimmed.includes(',')
    ? trimmed.replace(/\./g, '').replace(',', '.')
    : trimmed;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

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
  const [fractioned, setFractioned] = useState(false);
  const [cashRaw, setCashRaw] = useState('');
  const [otherMethod, setOtherMethod] = useState<Exclude<ManualPayMethod, 'dinheiro'> | ''>('');
  const [otherRaw, setOtherRaw] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const multa = Number(fine ?? 0);
  const juros = Number(interest ?? 0);
  const encargos = +(multa + juros).toFixed(2);
  const totalAtual = Number(total ?? 0);
  const totalSemJuros = +(totalAtual - encargos).toFixed(2);
  const expected = removeInterest ? totalSemJuros : totalAtual;
  const cashAmount = parseMoney(cashRaw);
  const otherAmount = parseMoney(otherRaw);
  const splitSum =
    cashAmount != null && otherAmount != null
      ? (toCents(cashAmount) + toCents(otherAmount)) / 100
      : null;
  const splitDiff = splitSum == null ? null : toCents(splitSum) - toCents(expected);

  const resetAndClose = () => {
    setMethod('');
    setRemoveInterest(false);
    setFractioned(false);
    setCashRaw('');
    setOtherMethod('');
    setOtherRaw('');
    onClose();
  };

  const handleConfirm = async () => {
    if (!method) {
      alert('Selecione a forma de pagamento');
      return;
    }

    let split: ManualPaySplit | undefined;
    if (method === 'dinheiro' && fractioned) {
      if (cashAmount == null || cashAmount <= 0) {
        alert('Informe o valor recebido em maos');
        return;
      }
      if (!otherMethod) {
        alert('Selecione a outra forma de pagamento');
        return;
      }
      if (otherAmount == null || otherAmount <= 0) {
        alert('Informe o valor recebido na outra forma');
        return;
      }
      if (toCents(cashAmount) + toCents(otherAmount) !== toCents(expected)) {
        alert(
          `A soma ${fmtBRL(cashAmount + otherAmount)} precisa fechar ${fmtBRL(expected)}`,
        );
        return;
      }
      split = { cashAmount, otherMethod, otherAmount };
    }

    setBusy(true);
    try {
      await onConfirm(method, removeInterest, split);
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
          onChange={(e) => {
            const next = e.target.value as ManualPayMethod | '';
            setMethod(next);
            if (next !== 'dinheiro') {
              setFractioned(false);
              setCashRaw('');
              setOtherMethod('');
              setOtherRaw('');
            }
          }}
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

        {method === 'dinheiro' && (
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={fractioned}
              onChange={(e) => {
                setFractioned(e.target.checked);
                if (!e.target.checked) {
                  setCashRaw('');
                  setOtherMethod('');
                  setOtherRaw('');
                }
              }}
              disabled={busy}
              className="mt-0.5"
            />
            <span>
              Pagamento Fracionado
              <span className="mt-0.5 block text-xs text-gray-400">
                Parte em maos e o restante em outra forma.
              </span>
            </span>
          </label>
        )}

        {method === 'dinheiro' && fractioned && (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-gray-400">
              {encargos > 0 && !removeInterest
                ? `Total a receber ${fmtBRL(expected)}, com juros de ${fmtBRL(encargos)}.`
                : encargos > 0 && removeInterest
                  ? `Total a receber ${fmtBRL(expected)}, sem os juros.`
                  : `Total a receber ${fmtBRL(expected)}.`}
            </p>
            <div>
              <label className="mb-1 block text-sm font-medium">Valor recebido em maos</label>
              <input
                type="text"
                inputMode="decimal"
                value={cashRaw}
                onChange={(e) => setCashRaw(e.target.value)}
                disabled={busy}
                placeholder="0,00"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Outra forma de pagamento</label>
              <select
                value={otherMethod}
                onChange={(e) =>
                  setOtherMethod(e.target.value as Exclude<ManualPayMethod, 'dinheiro'> | '')
                }
                disabled={busy}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
              >
                <option value="">Selecione...</option>
                {OTHER_METHODS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {otherMethod && (
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Valor recebido em {OTHER_METHODS.find((opt) => opt.value === otherMethod)?.label}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={otherRaw}
                  onChange={(e) => setOtherRaw(e.target.value)}
                  disabled={busy}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                />
              </div>
            )}
            {splitDiff != null && splitDiff !== 0 && (
              <p className="text-xs text-red-500">
                {splitDiff < 0
                  ? `Falta ${fmtBRL(Math.abs(splitDiff) / 100)} para fechar o total.`
                  : `Passou ${fmtBRL(splitDiff / 100)} do total.`}
              </p>
            )}
          </div>
        )}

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
                  : `Juros atuais ${fmtBRL(encargos)} entram no total`}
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
