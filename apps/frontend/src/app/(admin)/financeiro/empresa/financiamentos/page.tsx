'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { cancelFinancing, createFinancing, getFinancings, getFinancingStats } from '@/lib/api';
import {
  extractError,
  FINANCING_STATUS,
  FINANCING_TYPE,
  fmtBRL,
  fmtDate,
} from '@/lib/company-finance-utils';
import {
  btnPrimary,
  btnSecondary,
  CompanyFinanceModal,
  FieldLabel,
  inputClass,
  selectClass,
  StatCard,
  StatusBadge,
} from '@/components/company-finance/CompanyFinanceUi';

type Row = Record<string, unknown>;

export default function FinanciamentosPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<{ totalActiveDebt: number; openInstallments: number; overdueInstallments: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    type: 'vehicle',
    description: '',
    totalAmount: '',
    downPayment: '0',
    interestRate: '0.0199',
    iof: '0',
    installmentsCount: '12',
    startDate: '',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [listRes, statsRes] = await Promise.all([getFinancings(), getFinancingStats()]);
      setRows(listRes.data || []);
      setStats(statsRes.data);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    setSaving(true);
    try {
      await createFinancing({
        type: form.type,
        description: form.description,
        totalAmount: +form.totalAmount,
        downPayment: +form.downPayment,
        interestRate: +form.interestRate,
        iof: +form.iof,
        installmentsCount: +form.installmentsCount,
        startDate: form.startDate,
        notes: form.notes || undefined,
      });
      setModalOpen(false);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (id: number) => {
    if (!confirm('Cancelar este financiamento?')) return;
    try {
      await cancelFinancing(id);
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Financiamentos</h1>
        <button type="button" onClick={() => setModalOpen(true)} className={`flex items-center gap-2 ${btnPrimary}`}>
          <Plus size={16} /> Novo Financiamento
        </button>
      </div>

      {stats && (
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard label="Divida ativa" value={fmtBRL(stats.totalActiveDebt)} accent="red" />
          <StatCard label="Parcelas em aberto" value={String(stats.openInstallments)} accent="amber" />
          <StatCard label="Parcelas vencidas" value={String(stats.overdueInstallments)} accent="red" />
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
              <th className="p-3 text-left font-medium text-gray-500">Descricao</th>
              <th className="p-3 text-right font-medium text-gray-500">Valor total</th>
              <th className="p-3 text-left font-medium text-gray-500">Parcelas</th>
              <th className="p-3 text-right font-medium text-gray-500">Saldo devedor</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" size={24} /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-gray-500">Nenhum financiamento cadastrado</td></tr>
            ) : (
              rows.map((row) => {
                const st = FINANCING_STATUS[String(row.status)] || FINANCING_STATUS.active;
                const paid = Number(row.paid_installments) || 0;
                const total = Number(row.installments_count) || 0;
                return (
                  <tr key={String(row.id)} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="p-3">
                      <StatusBadge label={FINANCING_TYPE[String(row.type)] || String(row.type)} className="bg-blue-500/15 text-blue-400" />
                    </td>
                    <td className="p-3 font-medium">{String(row.description)}</td>
                    <td className="p-3 text-right">{fmtBRL(row.total_amount as number)}</td>
                    <td className="p-3">{paid} / {total}</td>
                    <td className="p-3 text-right">{fmtBRL(row.remaining_debt as number)}</td>
                    <td className="p-3"><StatusBadge label={st.label} className={st.className} /></td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/financeiro/empresa/financiamentos/${row.id}`} className="text-xs text-[#DC2626] hover:underline">
                          Ver Parcelas
                        </Link>
                        {row.status === 'active' && paid === 0 && (
                          <button type="button" onClick={() => handleCancel(Number(row.id))} className="text-xs text-gray-400 hover:underline">
                            Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <CompanyFinanceModal open={modalOpen} title="Novo Financiamento" onClose={() => setModalOpen(false)} wide>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <FieldLabel>Tipo</FieldLabel>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={selectClass}>
              <option value="vehicle">Veiculo</option>
              <option value="equipment">Equipamento de Rede</option>
              <option value="loan">Emprestimo Bancario</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <FieldLabel>Descricao</FieldLabel>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </div>
          <div><FieldLabel>Valor total</FieldLabel><input type="number" step="0.01" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Entrada</FieldLabel><input type="number" step="0.01" value={form.downPayment} onChange={(e) => setForm({ ...form, downPayment: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Taxa mensal (ex: 0.0199)</FieldLabel><input type="number" step="0.0001" value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>IOF</FieldLabel><input type="number" step="0.01" value={form.iof} onChange={(e) => setForm({ ...form, iof: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Numero de parcelas</FieldLabel><input type="number" value={form.installmentsCount} onChange={(e) => setForm({ ...form, installmentsCount: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Primeira parcela</FieldLabel><input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} /></div>
          <div className="md:col-span-2">
            <FieldLabel>Observacoes</FieldLabel>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={2} />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancelar</button>
          <button type="button" onClick={handleCreate} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Criar e gerar parcelas'}</button>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
