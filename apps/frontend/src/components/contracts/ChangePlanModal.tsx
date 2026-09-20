'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { changePlan, getChangePlanPreview } from '@/lib/api';
import { getServicePlans, getServicePlansByPop } from '@/lib/isp-api';

type Plan = {
  id: number;
  name: string;
  price: number | string;
  download_mbps?: number;
  upload_mbps?: number;
};

type PreviewData = {
  current_plan: string;
  current_price: number | string;
  new_plan: string;
  new_price: number | string;
  new_mikrotik_profile?: string;
  pending_invoices: Array<{ id: number; amount: number; due_date: string }>;
  pending_total: number;
  new_invoices_preview: Array<{
    numero: number;
    due_date: string;
    amount: number;
    is_proportional: boolean;
  }>;
  new_total: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  contractId: number | string;
  currentPlanId: number;
  currentPlanName: string;
  currentPrice: number | string;
  popId?: number | null;
  onSuccess: () => void;
};

export function contractAllowsPlanChange(status?: string | null): boolean {
  return status === 'active' || status === 'inactive' || status === 'suspended';
}

export function ChangePlanButton({
  onClick,
}: {
  onClick: (e?: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: 'rgba(249,115,22,0.12)',
        color: '#F97316',
        border: '0.5px solid rgba(249,115,22,0.3)',
        borderRadius: '6px',
        padding: '4px 12px',
        fontSize: '12px',
        cursor: 'pointer',
      }}
    >
      Trocar Plano
    </button>
  );
}

const fmt = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));

const fmtDate = (value: string) => {
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return new Date(`${raw.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR');
  }
  return new Date(raw).toLocaleDateString('pt-BR');
};

export default function ChangePlanModal({
  open,
  onClose,
  contractId,
  currentPlanId,
  currentPlanName,
  currentPrice,
  popId,
  onSuccess,
}: Props) {
  const [step, setStep] = useState<'select' | 'preview' | 'success'>('select');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [newPlanId, setNewPlanId] = useState('');
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setStep('select');
      setNewPlanId('');
      setPreview(null);
      setResult(null);
      setError('');
      return;
    }
    const request = popId
      ? getServicePlansByPop(popId)
      : getServicePlans();
    request
      .then((r) => setPlans((r.data || []).filter((p: Plan) => Number(p.id) !== Number(currentPlanId))))
      .catch(() => setPlans([]));
  }, [open, currentPlanId, popId]);

  const handlePreview = async () => {
    if (!newPlanId) {
      setError('Selecione o novo plano');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await getChangePlanPreview(contractId, Number(newPlanId));
      setPreview(data);
      setStep('preview');
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao carregar preview');
    }
    setBusy(false);
  };

  const handleConfirm = async (cancelPendingInvoices: boolean) => {
    if (!newPlanId) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await changePlan(contractId, {
        new_plan_id: Number(newPlanId),
        cancel_pending_invoices: cancelPendingInvoices,
      });
      setResult(data);
      setStep('success');
      onSuccess();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao trocar plano');
    }
    setBusy(false);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
        {step === 'select' && (
          <>
            <h3 className="mb-1 text-lg font-semibold">Trocar Plano — Contrato #{contractId}</h3>
            <p className="mb-4 text-sm text-gray-500">
              Plano atual: <strong>{currentPlanName}</strong> — {fmt(currentPrice)}/mes
            </p>

            <label className="mb-1 block text-sm font-medium">Novo plano</label>
            <select
              value={newPlanId}
              onChange={(e) => setNewPlanId(e.target.value)}
              className="mb-4 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#1a1a1a]"
            >
              <option value="">Selecionar plano</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {fmt(p.price)}
                  {p.download_mbps ? ` (${p.download_mbps}M)` : ''}
                </option>
              ))}
            </select>

            {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handlePreview}
                disabled={busy || !newPlanId}
                className="rounded-lg border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] disabled:opacity-50"
              >
                {busy ? 'Carregando...' : 'Ver Preview'}
              </button>
            </div>
          </>
        )}

        {step === 'preview' && preview && (
          <>
            <h3 className="mb-4 text-lg font-semibold">Trocar Plano — Confirmacao</h3>

            <div className="mb-4 space-y-1 text-sm">
              <p>
                <span className="text-gray-500">Plano atual:</span>{' '}
                <strong>{preview.current_plan}</strong> — {fmt(preview.current_price)}/mes
              </p>
              <p>
                <span className="text-gray-500">Novo plano:</span>{' '}
                <strong>{preview.new_plan}</strong> — {fmt(preview.new_price)}/mes
              </p>
            </div>

            {preview.pending_invoices.length > 0 ? (
              <>
                <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="mb-2 font-medium text-amber-800 dark:text-amber-300">
                    Faturas pendentes do plano atual ({fmt(preview.pending_total)})
                  </p>
                  <ul className="space-y-1 text-amber-700 dark:text-amber-400">
                    {preview.pending_invoices.map((inv) => (
                      <li key={inv.id}>
                        Fatura #{inv.id} — {fmt(inv.amount)} — vence {fmtDate(inv.due_date)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-amber-800 dark:text-amber-300">
                    Deseja cancelar essas faturas e gerar novas com o valor do novo plano?
                  </p>
                </div>

                {preview.new_invoices_preview.length > 0 && (
                  <div className="mb-4 rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
                    <p className="mb-2 font-medium">Novas faturas que serao geradas</p>
                    <ul className="space-y-1 text-gray-600 dark:text-gray-400">
                      {preview.new_invoices_preview.map((inv) => (
                        <li key={inv.numero}>
                          Parcela {inv.numero} — {fmt(inv.amount)} — vence {fmtDate(inv.due_date)}
                          {inv.is_proportional ? ' (proporcional)' : ''}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 font-medium">Total novo: {fmt(preview.new_total)}</p>
                  </div>
                )}
              </>
            ) : (
              <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                Nenhuma fatura pendente encontrada. O plano sera alterado imediatamente.
              </p>
            )}

            <p className="mb-4 text-xs text-gray-500">
              Profile PPPoE sera atualizado automaticamente no Mikrotik
              {preview.new_mikrotik_profile ? ` para "${preview.new_mikrotik_profile}"` : ''}.
            </p>

            {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setStep('select')}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              {preview.pending_invoices.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleConfirm(false)}
                    disabled={busy}
                    className="rounded-lg border border-[#F97316] px-4 py-2 text-sm text-[#F97316] disabled:opacity-50"
                  >
                    {busy ? 'Processando...' : 'Manter faturas e trocar plano'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirm(true)}
                    disabled={busy}
                    className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm text-white hover:bg-[#B91C1C] disabled:opacity-50"
                  >
                    {busy ? 'Processando...' : 'Cancelar faturas e gerar novas'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConfirm(false)}
                  disabled={busy}
                  className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm text-white hover:bg-[#B91C1C] disabled:opacity-50"
                >
                  {busy ? 'Processando...' : 'Confirmar Troca'}
                </button>
              )}
            </div>
          </>
        )}

        {step === 'success' && result && (
          <>
            <h3 className="mb-4 text-lg font-semibold text-green-700 dark:text-green-400">
              Plano alterado com sucesso
            </h3>
            <div className="mb-6 space-y-1 text-sm">
              <p>
                {result.previous_plan} → <strong>{result.new_plan}</strong>
              </p>
              {result.invoices_cancelled > 0 && (
                <p>{result.invoices_cancelled} fatura(s) cancelada(s)</p>
              )}
              {result.invoices_generated > 0 && (
                <p>{result.invoices_generated} nova(s) fatura(s) gerada(s)</p>
              )}
              <p>
                Mikrotik: {result.mikrotik_updated ? 'atualizado' : result.mikrotik_warning || 'nao atualizado'}
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm text-white hover:bg-[#B91C1C]"
              >
                Fechar
              </button>
            </div>
          </>
        )}

        {busy && step !== 'select' && (
          <div className="mt-3 flex items-center gap-2 text-sm text-gray-500">
            <Loader2 size={14} className="animate-spin" />
            Processando...
          </div>
        )}
      </div>
    </div>
  );
}
