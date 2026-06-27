'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import {
  cancelAccountPayable,
  createAccountPayable,
  getAccountsPayable,
  getAccountsPayableStats,
  getFinCategories,
  getFinCategorySubtypes,
  payAccountPayable,
  updateAccountPayable,
} from '@/lib/api';
import {
  extractError,
  fmtBRL,
  fmtDate,
  PAYABLE_STATUS,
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
  StatCard,
  StatusBadge,
} from '@/components/company-finance/CompanyFinanceUi';

type Row = Record<string, unknown>;
type Category = { id: number; name: string };
type Subtype = { id: number; name: string };

export default function ContasPagarPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subtypes, setSubtypes] = useState<Subtype[]>([]);
  const [stats, setStats] = useState<{ totalPending: number; totalOverdue: number; totalPaidThisMonth: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modal, setModal] = useState<'create' | 'edit' | 'pay' | null>(null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    categoryId: '',
    subtypeId: '',
    description: '',
    supplier: '',
    amount: '',
    dueDate: '',
    notes: '',
  });
  const [payForm, setPayForm] = useState({ paidAmount: '', paymentMethod: 'PIX', paidAt: todayISO() });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (status) params.status = status;
      if (categoryId) params.category_id = categoryId;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const [listRes, statsRes, catRes] = await Promise.all([
        getAccountsPayable(params),
        getAccountsPayableStats(),
        getFinCategories('expense'),
      ]);
      setRows(listRes.data || []);
      setStats(statsRes.data);
      setCategories(catRes.data || []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [status, categoryId, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!form.categoryId) {
      setSubtypes([]);
      return;
    }
    getFinCategorySubtypes(+form.categoryId)
      .then((r) => setSubtypes(r.data?.length ? r.data : []))
      .catch(() => setSubtypes([]));
  }, [form.categoryId]);

  const openCreate = () => {
    setSelected(null);
    setForm({ categoryId: '', subtypeId: '', description: '', supplier: '', amount: '', dueDate: '', notes: '' });
    setModal('create');
  };

  const openEdit = (row: Row) => {
    setSelected(row);
    setForm({
      categoryId: String(row.category_id),
      subtypeId: row.subtype_id ? String(row.subtype_id) : '',
      description: String(row.description),
      supplier: String(row.supplier || ''),
      amount: String(row.amount),
      dueDate: String(row.due_date).slice(0, 10),
      notes: String(row.notes || ''),
    });
    setModal('edit');
  };

  const openPay = (row: Row) => {
    setSelected(row);
    setPayForm({ paidAmount: String(row.amount), paymentMethod: 'PIX', paidAt: todayISO() });
    setModal('pay');
  };

  const saveCreateEdit = async () => {
    setSaving(true);
    try {
      const payload = {
        categoryId: +form.categoryId,
        subtypeId: form.subtypeId ? +form.subtypeId : undefined,
        description: form.description,
        supplier: form.supplier || undefined,
        amount: +form.amount,
        dueDate: form.dueDate,
        notes: form.notes || undefined,
      };
      if (modal === 'edit' && selected) {
        await updateAccountPayable(Number(selected.id), payload);
      } else {
        await createAccountPayable(payload);
      }
      setModal(null);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const savePay = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await payAccountPayable(Number(selected.id), {
        paidAmount: +payForm.paidAmount,
        paymentMethod: payForm.paymentMethod,
        paidAt: payForm.paidAt,
      });
      setModal(null);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (row: Row) => {
    if (!confirm('Cancelar esta conta a pagar?')) return;
    try {
      await cancelAccountPayable(Number(row.id));
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Contas a Pagar</h1>
        <button type="button" onClick={openCreate} className={`flex items-center gap-2 ${btnPrimary}`}>
          <Plus size={16} /> Nova Conta
        </button>
      </div>

      {stats && (
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard label="Total Pendente" value={fmtBRL(stats.totalPending)} accent="amber" />
          <StatCard label="Total Vencido" value={fmtBRL(stats.totalOverdue)} accent="red" />
          <StatCard label="Pago este mes" value={fmtBRL(stats.totalPaidThisMonth)} accent="green" />
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
          <option value="">Todos os status</option>
          <option value="pending">Pendente</option>
          <option value="paid">Pago</option>
          <option value="overdue">Vencido</option>
          <option value="cancelled">Cancelado</option>
        </select>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectClass}>
          <option value="">Todas categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Descricao</th>
              <th className="p-3 text-left font-medium text-gray-500">Fornecedor</th>
              <th className="p-3 text-left font-medium text-gray-500">Categoria</th>
              <th className="p-3 text-right font-medium text-gray-500">Valor</th>
              <th className="p-3 text-left font-medium text-gray-500">Vencimento</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" size={24} /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-gray-500">Nenhuma conta encontrada</td></tr>
            ) : (
              rows.map((row) => {
                const st = PAYABLE_STATUS[String(row.status)] || PAYABLE_STATUS.pending;
                const isPending = row.status === 'pending';
                return (
                  <tr key={String(row.id)} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="p-3 font-medium">{String(row.description)}</td>
                    <td className="p-3 text-gray-500">{String(row.supplier || '-')}</td>
                    <td className="p-3 text-gray-500">
                      {String(row.category_name)}
                      {row.subtype_name ? ` / ${String(row.subtype_name)}` : ''}
                    </td>
                    <td className="p-3 text-right">{fmtBRL(row.amount as number)}</td>
                    <td className="p-3">{fmtDate(String(row.due_date))}</td>
                    <td className="p-3"><StatusBadge label={st.label} className={st.className} /></td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-2">
                        {isPending && (
                          <>
                            <button type="button" onClick={() => openPay(row)} className="text-xs text-green-500 hover:underline">Baixar</button>
                            <button type="button" onClick={() => openEdit(row)} className="text-xs text-[#DC2626] hover:underline">Editar</button>
                            <button type="button" onClick={() => handleCancel(row)} className="text-xs text-gray-400 hover:underline">Cancelar</button>
                          </>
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

      <CompanyFinanceModal open={modal === 'create' || modal === 'edit'} title={modal === 'edit' ? 'Editar Conta' : 'Nova Conta a Pagar'} onClose={() => setModal(null)}>
        <div className="space-y-3">
          <div>
            <FieldLabel>Categoria</FieldLabel>
            <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value, subtypeId: '' })} className={selectClass} required>
              <option value="">Selecione...</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {subtypes.length > 0 && (
            <div>
              <FieldLabel>Sub-tipo</FieldLabel>
              <select value={form.subtypeId} onChange={(e) => setForm({ ...form, subtypeId: e.target.value })} className={selectClass}>
                <option value="">Nenhum</option>
                {subtypes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div><FieldLabel>Descricao</FieldLabel><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Fornecedor</FieldLabel><input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Valor</FieldLabel><input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Vencimento</FieldLabel><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Observacoes</FieldLabel><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={2} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={saveCreateEdit} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>

      <CompanyFinanceModal open={modal === 'pay'} title="Baixar Conta" onClose={() => setModal(null)}>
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
            <button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={savePay} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Confirmar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
