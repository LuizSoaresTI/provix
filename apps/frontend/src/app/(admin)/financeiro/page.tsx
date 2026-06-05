'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, Receipt } from 'lucide-react';
import { getInvoices, getInvoiceStats, updateOverdue, cancelInvoice } from '@/lib/invoices-api';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';

const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export default function FinanceiroPage() {
  const router = useRouter();
  const [stats, setStats] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [refMonth, setRefMonth] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchStats = () => getInvoiceStats().then(r => setStats(r.data)).catch(() => {});
  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    const params: any = { page, limit: 15 };
    if (statusFilter) params.status = statusFilter;
    if (refMonth) params.referenceMonth = refMonth;
    try { const { data } = await getInvoices(params); setInvoices(data.data); setTotal(data.total); setTotalPages(data.totalPages); } catch (e) {}
    setLoading(false);
  }, [page, statusFilter, refMonth]);

  useEffect(() => { fetchStats(); fetchInvoices(); }, [fetchInvoices]);

  const handleUpdateOverdue = async () => { if (confirm('Atualizar faturas vencidas?')) { const r = await updateOverdue(); alert(`${r.data.updated} fatura(s) atualizada(s)`); fetchStats(); fetchInvoices(); } };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Financeiro</h1>
        <div className="flex gap-2">
          <button onClick={() => router.push('/financeiro/gerar')} className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium"><Plus size={16} />Gerar Fatura</button>
          <button onClick={handleUpdateOverdue} className="flex items-center gap-2 px-3 py-2 border border-border rounded-md text-sm hover:bg-accent"><RefreshCw size={14} />Atualizar Vencidas</button>
        </div>
      </div>

      {stats && <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="border border-border rounded-lg p-4 bg-card"><span className="text-sm text-muted-foreground">Total Faturado</span><p className="text-2xl font-bold mt-1">{fmt(stats.totalInvoiced)}</p></div>
        <div className="border border-border rounded-lg p-4 bg-card"><span className="text-sm text-muted-foreground">Recebido</span><p className="text-2xl font-bold mt-1 text-green-500">{fmt(stats.totalPaid)}</p></div>
        <div className="border border-border rounded-lg p-4 bg-card"><span className="text-sm text-muted-foreground">Pendente</span><p className="text-2xl font-bold mt-1 text-amber-500">{fmt(stats.totalPending)}</p></div>
        <div className="border border-border rounded-lg p-4 bg-card"><span className="text-sm text-muted-foreground">Vencido</span><p className="text-2xl font-bold mt-1 text-red-500">{fmt(stats.totalOverdue)}</p></div>
      </div>}

      <div className="flex gap-3 mb-4">
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-border bg-background text-sm">
          <option value="">Todos</option><option value="pending">Pendente</option><option value="paid">Pago</option><option value="overdue">Vencido</option><option value="cancelled">Cancelado</option>
        </select>
        <input type="month" value={refMonth} onChange={e => { setRefMonth(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-border bg-background text-sm" />
      </div>

      <div className="border border-border rounded-lg bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border bg-muted/50">
            <th className="text-left p-3 font-medium text-muted-foreground">Cliente</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Plano</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Mês</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Vencimento</th>
            <th className="text-right p-3 font-medium text-muted-foreground">Valor</th>
            <th className="text-right p-3 font-medium text-muted-foreground">Total</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Ações</th>
          </tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={8} className="p-4"><div className="h-4 bg-muted rounded animate-pulse"></div></td></tr> :
            invoices.length === 0 ? <tr><td colSpan={8} className="p-8 text-center text-muted-foreground"><Receipt size={40} className="mx-auto mb-2 opacity-50" />Nenhuma fatura encontrada</td></tr> :
            invoices.map(inv => (
              <tr key={inv.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <td className="p-3 font-medium">{inv.client_name}</td>
                <td className="p-3 text-muted-foreground">{inv.service_plan_name}</td>
                <td className="p-3">{inv.reference_month}</td>
                <td className="p-3">{new Date(inv.due_date).toLocaleDateString('pt-BR')}</td>
                <td className="p-3 text-right">{fmt(+inv.amount)}</td>
                <td className="p-3 text-right font-medium">{fmt(+inv.total)}</td>
                <td className="p-3"><InvoiceStatusBadge status={inv.status} /></td>
                <td className="p-3"><button onClick={() => router.push(`/financeiro/${inv.id}`)} className="text-primary text-xs hover:underline">Detalhes</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && <div className="flex justify-end mt-4 gap-1">{Array.from({length:totalPages},(_,i)=><button key={i} onClick={()=>setPage(i+1)} className={`px-3 py-1 rounded text-sm ${page===i+1?'bg-primary text-white':'bg-muted hover:bg-accent'}`}>{i+1}</button>)}</div>}
    </div>
  );
}
