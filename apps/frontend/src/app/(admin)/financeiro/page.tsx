'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, Receipt, Search, X, Loader2, FileSpreadsheet } from 'lucide-react';
import { getInvoiceStats, updateOverdue } from '@/lib/invoices-api';
import { searchFinancialInvoices, cancelTitulo } from '@/lib/api';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';
import { useAuth } from '@/hooks/useAuth';

type InvoiceRow = {
  id: number | string;
  client_id: number | string;
  client_name: string;
  service_plan_name: string;
  reference_month: string;
  due_date: string;
  amount: number | string;
  total: number | string;
  status: string;
};

const fmt = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);

export default function FinanceiroPage() {
  const router = useRouter();
  const { user } = useAuth();
  const canImportEfi = user?.role === 'admin' || user?.role === 'financial';
  const [stats, setStats] = useState<{
    totalInvoiced: number;
    totalPaid: number;
    totalPending: number;
    totalOverdue: number;
  } | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  const fetchStats = () =>
    getInvoiceStats()
      .then((r) => setStats(r.data))
      .catch(() => {});

  useEffect(() => {
    fetchStats();
  }, []);

  const handleSearch = useCallback((value: string) => {
    setSearchQuery(value);
    clearTimeout(debounceRef.current);

    if (value.trim().length < 2) {
      setInvoices([]);
      setSearchLoading(false);
      return;
    }

    setSearchLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await searchFinancialInvoices(value.trim());
        setInvoices(data || []);
      } catch {
        setInvoices([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);
  }, []);

  const clearSearch = () => {
    setSearchQuery('');
    setInvoices([]);
  };

  const handleUpdateOverdue = async () => {
    if (!confirm('Atualizar faturas vencidas?')) return;
    const r = await updateOverdue();
    alert(`${r.data.updated} fatura(s) atualizada(s)`);
    fetchStats();
    if (searchQuery.trim().length >= 2) handleSearch(searchQuery);
  };

  const handleCancel = async (inv: InvoiceRow) => {
    const reason = prompt('Motivo do cancelamento do titulo:');
    if (!reason?.trim()) return;
    if (!confirm(`Cancelar titulo #${inv.id} de ${inv.client_name}?`)) return;
    try {
      const result = await cancelTitulo(inv.client_id, inv.id, reason.trim());
      if (result.data?.gateway_warning) {
        alert(`Titulo cancelado.\n\nAviso portador: ${result.data.gateway_warning}`);
      }
      setInvoices((prev) => prev.filter((i) => i.id !== inv.id));
      fetchStats();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao cancelar titulo');
    }
  };

  const showTable = searchQuery.trim().length >= 2;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Titulos</h1>
        <div className="flex gap-2">
          {canImportEfi && (
            <button
              type="button"
              onClick={() => router.push('/financeiro/importar-efi')}
              className="btn-neutral flex items-center gap-2 text-sm"
            >
              <FileSpreadsheet size={14} />
              Importar Boletos Efi
            </button>
          )}
          <button
            type="button"
            onClick={() => router.push('/financeiro/gerar')}
            className="flex items-center gap-2 rounded-md bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
          >
            <Plus size={16} />
            Gerar Titulo
          </button>
          <button
            type="button"
            onClick={handleUpdateOverdue}
            className="btn-neutral flex items-center gap-2 text-sm"
          >
            <RefreshCw size={14} />
            Atualizar Vencidas
          </button>
        </div>
      </div>

      {stats && (
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
            <span className="text-sm text-gray-500">Total Faturado</span>
            <p className="mt-1 text-2xl font-bold">{fmt(stats.totalInvoiced)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
            <span className="text-sm text-gray-500">Recebido</span>
            <p className="mt-1 text-2xl font-bold text-green-500">{fmt(stats.totalPaid)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
            <span className="text-sm text-gray-500">Pendente</span>
            <p className="mt-1 text-2xl font-bold text-amber-500">{fmt(stats.totalPending)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
            <span className="text-sm text-gray-500">Vencido</span>
            <p className="mt-1 text-2xl font-bold text-red-500">{fmt(stats.totalOverdue)}</p>
          </div>
        </div>
      )}

      <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 dark:border-gray-700 dark:bg-[#0a0a0a]">
          <Search size={16} className="flex-shrink-0 text-gray-400" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Pesquisar por nome ou ID do cliente..."
            className="w-full border-none bg-transparent text-sm text-gray-900 outline-none dark:text-gray-100"
          />
          {searchLoading && <Loader2 size={14} className="animate-spin text-gray-400" aria-hidden="true" />}
          {searchQuery && !searchLoading && (
            <button
              type="button"
              onClick={clearSearch}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              aria-label="Limpar pesquisa"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {!showTable && (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center dark:border-gray-800 dark:bg-[#111111]">
          <Search size={32} className="mx-auto mb-3 text-gray-300 dark:text-gray-600" aria-hidden="true" />
          <p className="m-0 text-sm font-medium text-gray-600 dark:text-gray-300">Pesquise um cliente</p>
          <p className="m-0 mt-1 text-sm text-gray-400">
            Digite o nome ou ID do cliente para ver seus titulos
          </p>
        </div>
      )}

      {showTable && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
                <th className="p-3 text-left font-medium text-gray-500">Cliente</th>
                <th className="p-3 text-left font-medium text-gray-500">Plano</th>
                <th className="p-3 text-left font-medium text-gray-500">Mes</th>
                <th className="p-3 text-left font-medium text-gray-500">Vencimento</th>
                <th className="p-3 text-right font-medium text-gray-500">Valor</th>
                <th className="p-3 text-right font-medium text-gray-500">Total</th>
                <th className="p-3 text-left font-medium text-gray-500">Status</th>
                <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {searchLoading ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <div className="h-4 animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-gray-500">
                    <Receipt size={40} className="mx-auto mb-2 opacity-50" />
                    Nenhuma fatura encontrada para &quot;{searchQuery}&quot;
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className="border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-[#0a0a0a]"
                  >
                    <td className="p-3 font-medium">{inv.client_name}</td>
                    <td className="p-3 text-gray-500">{inv.service_plan_name}</td>
                    <td className="p-3">{inv.reference_month}</td>
                    <td className="p-3">{new Date(inv.due_date).toLocaleDateString('pt-BR')}</td>
                    <td className="p-3 text-right">{fmt(inv.amount)}</td>
                    <td className="p-3 text-right font-medium">{fmt(inv.total)}</td>
                    <td className="p-3">
                      <InvoiceStatusBadge status={inv.status} />
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => router.push(`/financeiro/${inv.id}`)}
                          className="text-xs text-[#DC2626] hover:underline"
                        >
                          Detalhes
                        </button>
                        {inv.status !== 'paid' && inv.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleCancel(inv)}
                            className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs text-[#DC2626] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30"
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
