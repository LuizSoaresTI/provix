'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { createTransaction, deleteTransaction, getFinCategories, getTransactions } from '@/lib/api';
import { extractError, fmtBRL, fmtDate } from '@/lib/company-finance-utils';
import {
  btnPrimary,
  btnSecondary,
  CompanyFinanceModal,
  FieldLabel,
  inputClass,
  selectClass,
  StatusBadge,
} from '@/components/company-finance/CompanyFinanceUi';

type Row = Record<string, unknown>;
type Category = { id: number; name: string; type: string };

export default function LancamentosPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    type: 'expense',
    categoryId: '',
    description: '',
    amount: '',
    transactionDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'PIX',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (type) params.type = type;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const [listRes, catRes] = await Promise.all([
        getTransactions(params),
        getFinCategories(),
      ]);
      setRows(listRes.data || []);
      setCategories(catRes.data || []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [type, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredCategories = categories.filter((c) => c.type === (form.type === 'income' ? 'revenue' : 'expense'));

  const handleCreate = async () => {
    setSaving(true);
    try {
      await createTransaction({
        type: form.type,
        categoryId: form.categoryId ? +form.categoryId : undefined,
        description: form.description,
        amount: +form.amount,
        transactionDate: form.transactionDate,
        paymentMethod: form.paymentMethod || undefined,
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

  const handleDelete = async (id: number) => {
    if (!confirm('Excluir este lancamento?')) return;
    try {
      await deleteTransaction(id);
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Lancamentos Manuais</h1>
        <button
          type="button"
          onClick={() => {
            setForm({
              type: 'expense',
              categoryId: '',
              description: '',
              amount: '',
              transactionDate: new Date().toISOString().slice(0, 10),
              paymentMethod: 'PIX',
              notes: '',
            });
            setModalOpen(true);
          }}
          className={`flex items-center gap-2 ${btnPrimary}`}
        >
          <Plus size={16} /> Novo Lancamento
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
          <option value="">Todos tipos</option>
          <option value="income">Entrada</option>
          <option value="expense">Saida</option>
        </select>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Data</th>
              <th className="p-3 text-left font-medium text-gray-500">Descricao</th>
              <th className="p-3 text-left font-medium text-gray-500">Categoria</th>
              <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
              <th className="p-3 text-right font-medium text-gray-500">Valor</th>
              <th className="p-3 text-left font-medium text-gray-500">Pagamento</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" size={24} /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-gray-500">Nenhum lancamento encontrado</td></tr>
            ) : (
              rows.map((row) => {
                const isIncome = row.type === 'income';
                return (
                  <tr key={String(row.id)} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="p-3">{fmtDate(String(row.transaction_date))}</td>
                    <td className="p-3 font-medium">{String(row.description)}</td>
                    <td className="p-3 text-gray-500">{String(row.category_name || '-')}</td>
                    <td className="p-3">
                      <StatusBadge
                        label={isIncome ? 'Entrada' : 'Saida'}
                        className={isIncome ? 'bg-green-500/15 text-green-500' : 'bg-red-500/15 text-red-500'}
                      />
                    </td>
                    <td className={`p-3 text-right font-medium ${isIncome ? 'text-green-500' : 'text-red-500'}`}>
                      {fmtBRL(row.amount as number)}
                    </td>
                    <td className="p-3 text-gray-500">{String(row.payment_method || '-')}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => handleDelete(Number(row.id))} className="text-red-500 hover:text-red-400">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <CompanyFinanceModal open={modalOpen} title="Novo Lancamento" onClose={() => setModalOpen(false)}>
        <div className="space-y-3">
          <div>
            <FieldLabel>Tipo</FieldLabel>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, categoryId: '' })} className={selectClass}>
              <option value="income">Entrada</option>
              <option value="expense">Saida</option>
            </select>
          </div>
          <div><FieldLabel>Descricao</FieldLabel><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></div>
          <div>
            <FieldLabel>Categoria (opcional)</FieldLabel>
            <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={selectClass}>
              <option value="">Nenhuma</option>
              {filteredCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><FieldLabel>Valor</FieldLabel><input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Data</FieldLabel><input type="date" value={form.transactionDate} onChange={(e) => setForm({ ...form, transactionDate: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Forma de pagamento</FieldLabel><input value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Observacoes</FieldLabel><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={2} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={handleCreate} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
