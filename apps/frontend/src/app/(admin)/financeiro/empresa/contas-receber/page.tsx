'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import {
  cancelAccountReceivable,
  createAccountReceivable,
  getAccountsReceivable,
  getAccountsReceivableStats,
  receiveAccount,
  updateAccountReceivable,
} from '@/lib/api';
import {
  extractError,
  fmtBRL,
  fmtDate,
  PAYMENT_METHODS,
  RECEIVABLE_STATUS,
  RECEIVABLE_TYPE,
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

export default function ContasReceberPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<{ totalPending: number; totalReceivedThisMonth: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modal, setModal] = useState<'create' | 'edit' | 'receive' | null>(null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    type: 'service',
    description: '',
    clientName: '',
    amount: '',
    dueDate: '',
    notes: '',
  });
  const [recvForm, setRecvForm] = useState({ receivedAmount: '', paymentMethod: 'PIX', receivedAt: todayISO() });

  const overdueTotal = rows
    .filter((r) => r.status === 'pending' && String(r.due_date).slice(0, 10) < todayISO())
    .reduce((s, r) => s + Number(r.amount), 0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (status) params.status = status;
      if (type) params.type = type;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const [listRes, statsRes] = await Promise.all([
        getAccountsReceivable(params),
        getAccountsReceivableStats(),
      ]);
      setRows(listRes.data || []);
      setStats(statsRes.data);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [status, type, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setSelected(null);
    setForm({ type: 'service', description: '', clientName: '', amount: '', dueDate: '', notes: '' });
    setModal('create');
  };

  const openEdit = (row: Row) => {
    setSelected(row);
    setForm({
      type: String(row.type),
      description: String(row.description),
      clientName: String(row.client_name || row.linked_client_name || ''),
      amount: String(row.amount),
      dueDate: String(row.due_date).slice(0, 10),
      notes: String(row.notes || ''),
    });
    setModal('edit');
  };

  const openReceive = (row: Row) => {
    setSelected(row);
    setRecvForm({ receivedAmount: String(row.amount), paymentMethod: 'PIX', receivedAt: todayISO() });
    setModal('receive');
  };

  const saveCreateEdit = async () => {
    setSaving(true);
    try {
      const payload = {
        type: form.type,
        description: form.description,
        clientName: form.clientName || undefined,
        amount: +form.amount,
        dueDate: form.dueDate,
        notes: form.notes || undefined,
      };
      if (modal === 'edit' && selected) {
        await updateAccountReceivable(Number(selected.id), payload);
      } else {
        await createAccountReceivable(payload);
      }
      setModal(null);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const saveReceive = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await receiveAccount(Number(selected.id), {
        receivedAmount: +recvForm.receivedAmount,
        paymentMethod: recvForm.paymentMethod,
        receivedAt: recvForm.receivedAt,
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
    if (!confirm('Cancelar esta conta a receber?')) return;
    try {
      await cancelAccountReceivable(Number(row.id));
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Contas a Receber</h1>
        <button type="button" onClick={openCreate} className={`flex items-center gap-2 ${btnPrimary}`}>
          <Plus size={16} /> Nova Conta
        </button>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard label="Total Pendente" value={fmtBRL(stats?.totalPending ?? 0)} accent="amber" />
        <StatCard label="Total Vencido" value={fmtBRL(overdueTotal)} accent="red" />
        <StatCard label="Recebido este mes" value={fmtBRL(stats?.totalReceivedThisMonth ?? 0)} accent="green" />
      </div>

      <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
          <option value="">Todos status</option>
          <option value="pending">Pendente</option>
          <option value="received">Recebido</option>
          <option value="overdue">Vencido</option>
          <option value="cancelled">Cancelado</option>
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
          <option value="">Todos tipos</option>
          <option value="equipment_sale">Venda de Equipamento</option>
          <option value="service">Servico Avulso</option>
          <option value="other">Outros</option>
        </select>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Descricao</th>
              <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
              <th className="p-3 text-left font-medium text-gray-500">Cliente</th>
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
                const st = RECEIVABLE_STATUS[String(row.status)] || RECEIVABLE_STATUS.pending;
                const isPending = row.status === 'pending';
                return (
                  <tr key={String(row.id)} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="p-3 font-medium">{String(row.description)}</td>
                    <td className="p-3"><StatusBadge label={RECEIVABLE_TYPE[String(row.type)] || String(row.type)} className="bg-gray-500/15 text-gray-300" /></td>
                    <td className="p-3 text-gray-500">{String(row.client_name || row.linked_client_name || '-')}</td>
                    <td className="p-3 text-right">{fmtBRL(row.amount as number)}</td>
                    <td className="p-3">{fmtDate(String(row.due_date))}</td>
                    <td className="p-3"><StatusBadge label={st.label} className={st.className} /></td>
                    <td className="p-3">
                      {isPending && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => openReceive(row)} className="text-xs text-green-500 hover:underline">Baixar</button>
                          <button type="button" onClick={() => openEdit(row)} className="text-xs text-[#DC2626] hover:underline">Editar</button>
                          <button type="button" onClick={() => handleCancel(row)} className="text-xs text-gray-400 hover:underline">Cancelar</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <CompanyFinanceModal open={modal === 'create' || modal === 'edit'} title={modal === 'edit' ? 'Editar Conta' : 'Nova Conta a Receber'} onClose={() => setModal(null)}>
        <div className="space-y-3">
          <div>
            <FieldLabel>Tipo</FieldLabel>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={selectClass}>
              <option value="equipment_sale">Venda de Equipamento</option>
              <option value="service">Servico Avulso</option>
              <option value="other">Outros</option>
            </select>
          </div>
          <div><FieldLabel>Descricao</FieldLabel><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Cliente (opcional)</FieldLabel><input value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className={inputClass} placeholder="Nome do cliente" /></div>
          <div><FieldLabel>Valor</FieldLabel><input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Vencimento</FieldLabel><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputClass} /></div>
          <div><FieldLabel>Observacoes</FieldLabel><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={2} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={saveCreateEdit} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>

      <CompanyFinanceModal open={modal === 'receive'} title="Baixar Receita" onClose={() => setModal(null)}>
        <div className="space-y-3">
          <div><FieldLabel>Valor recebido</FieldLabel><input type="number" step="0.01" value={recvForm.receivedAmount} onChange={(e) => setRecvForm({ ...recvForm, receivedAmount: e.target.value })} className={inputClass} /></div>
          <div>
            <FieldLabel>Forma de pagamento</FieldLabel>
            <select value={recvForm.paymentMethod} onChange={(e) => setRecvForm({ ...recvForm, paymentMethod: e.target.value })} className={selectClass}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div><FieldLabel>Data do recebimento</FieldLabel><input type="date" value={recvForm.receivedAt} onChange={(e) => setRecvForm({ ...recvForm, receivedAt: e.target.value })} className={inputClass} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={saveReceive} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Confirmar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
