'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getFinancing, payFinancingInstallment } from '@/lib/api';
import {
  extractError,
  FINANCING_TYPE,
  fmtBRL,
  fmtDate,
  INSTALLMENT_STATUS,
  PAYMENT_METHODS,
  todayISO,
} from '@/lib/company-finance-utils';
import {
  btnPrimary,
  btnSecondary,
  CompanyFinanceModal,
  FieldLabel,
  inputClass,
  selectClass,
  StatusBadge,
} from '@/components/company-finance/CompanyFinanceUi';

type Installment = Record<string, unknown>;
type Financing = Record<string, unknown> & { installments: Installment[] };

export default function FinanciamentoDetalhePage() {
  const params = useParams();
  const router = useRouter();
  const id = +params.id;
  const [data, setData] = useState<Financing | null>(null);
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState<Installment | null>(null);
  const [saving, setSaving] = useState(false);
  const [payForm, setPayForm] = useState({ paidAmount: '', paymentMethod: 'PIX', paidAt: todayISO() });

  const load = async () => {
    setLoading(true);
    try {
      const { data: res } = await getFinancing(id);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) load();
  }, [id]);

  const openPay = (inst: Installment) => {
    setPayModal(inst);
    setPayForm({ paidAmount: String(inst.total_amount), paymentMethod: 'PIX', paidAt: todayISO() });
  };

  const savePay = async () => {
    if (!payModal) return;
    setSaving(true);
    try {
      await payFinancingInstallment(id, Number(payModal.id), {
        paidAmount: +payForm.paidAmount,
        paymentMethod: payForm.paymentMethod,
        paidAt: payForm.paidAt,
      });
      setPayModal(null);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!data) {
    return <p className="text-center text-gray-500">Financiamento nao encontrado</p>;
  }

  const financed = Number(data.total_amount) - Number(data.down_payment) + Number(data.iof);

  return (
    <div>
      <button type="button" onClick={() => router.push('/financeiro/empresa/financiamentos')} className="mb-4 flex items-center gap-2 text-sm text-gray-500 hover:text-gray-300">
        <ArrowLeft size={16} /> Voltar
      </button>

      <h1 className="mb-2 text-2xl font-bold">{String(data.description)}</h1>
      <p className="mb-6 text-sm text-gray-500">{FINANCING_TYPE[String(data.type)] || String(data.type)}</p>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <span className="text-xs text-gray-500">Valor total</span>
          <p className="font-bold">{fmtBRL(data.total_amount as number)}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <span className="text-xs text-gray-500">Entrada</span>
          <p className="font-bold">{fmtBRL(data.down_payment as number)}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <span className="text-xs text-gray-500">Taxa mensal</span>
          <p className="font-bold">{(Number(data.interest_rate) * 100).toFixed(2)}%</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <span className="text-xs text-gray-500">Valor financiado (PV)</span>
          <p className="font-bold">{fmtBRL(financed)}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">#</th>
              <th className="p-3 text-left font-medium text-gray-500">Vencimento</th>
              <th className="p-3 text-right font-medium text-gray-500">Principal</th>
              <th className="p-3 text-right font-medium text-gray-500">Juros</th>
              <th className="p-3 text-right font-medium text-gray-500">Total</th>
              <th className="p-3 text-right font-medium text-gray-500">Saldo</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {(data.installments || []).map((inst) => {
              const st = INSTALLMENT_STATUS[String(inst.status)] || INSTALLMENT_STATUS.pending;
              const canPay = inst.status === 'pending' || inst.status === 'overdue';
              return (
                <tr key={String(inst.id)} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="p-3">{String(inst.installment_number)}</td>
                  <td className="p-3">{fmtDate(String(inst.due_date))}</td>
                  <td className="p-3 text-right">{fmtBRL(inst.principal_amount as number)}</td>
                  <td className="p-3 text-right">{fmtBRL(inst.interest_amount as number)}</td>
                  <td className="p-3 text-right font-medium">{fmtBRL(inst.total_amount as number)}</td>
                  <td className="p-3 text-right">{fmtBRL(inst.remaining_balance as number)}</td>
                  <td className="p-3"><StatusBadge label={st.label} className={st.className} /></td>
                  <td className="p-3">
                    {canPay && data.status === 'active' && (
                      <button type="button" onClick={() => openPay(inst)} className="text-xs text-green-500 hover:underline">
                        Baixar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <CompanyFinanceModal open={!!payModal} title={`Baixar Parcela ${payModal?.installment_number}`} onClose={() => setPayModal(null)}>
        <div className="space-y-3">
          <div><FieldLabel>Valor pago</FieldLabel><input type="number" step="0.01" value={payForm.paidAmount} onChange={(e) => setPayForm({ ...payForm, paidAmount: e.target.value })} className={inputClass} /></div>
          <div>
            <FieldLabel>Forma de pagamento</FieldLabel>
            <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className={selectClass}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div><FieldLabel>Data do pagamento</FieldLabel><input type="date" value={payForm.paidAt} onChange={(e) => setPayForm({ ...payForm, paidAt: e.target.value })} className={inputClass} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModal(null)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={savePay} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Confirmar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
