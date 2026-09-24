'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { getUserCashbox, getUserCashboxes } from '@/lib/api';
import { currentMonth, fmtBRL, fmtDate } from '@/lib/company-finance-utils';
import { StatCard } from '@/components/company-finance/CompanyFinanceUi';
import { useAuth } from '@/hooks/useAuth';

type CashboxRow = {
  id: number;
  user_id: number;
  user_name: string;
  entries_count: number;
  total_amount: number;
};

type CashboxEntry = {
  id: number;
  invoice_id: number | null;
  client_id: number | null;
  client_name: string;
  amount: number;
  payment_method: string;
  description: string;
  created_at: string;
};

const METHOD_LABELS: Record<string, string> = {
  pix: 'PIX',
  dinheiro: 'Dinheiro/Loja',
  cartao: 'Cartao',
  boleto: 'Boleto',
};

function monthRange(month: string) {
  const [year, m] = month.split('-').map(Number);
  const lastDay = new Date(year, m, 0).getDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

export default function CaixaPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [periodMode, setPeriodMode] = useState<'current' | 'custom'>('current');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [list, setList] = useState<CashboxRow[]>([]);
  const [mine, setMine] = useState<CashboxRow | null>(null);
  const [company, setCompany] = useState({ entries_count: 0, total_amount: 0 });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [entries, setEntries] = useState<CashboxEntry[]>([]);
  const [selected, setSelected] = useState<CashboxRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(false);

  const periodParams = () => {
    if (periodMode === 'current') {
      const range = monthRange(currentMonth());
      return { date_from: range.from, date_to: range.to };
    }
    if (dateFrom && dateTo) return { date_from: dateFrom, date_to: dateTo };
    return {};
  };

  const loadList = async () => {
    setLoading(true);
    try {
      const params = periodParams();
      if (periodMode === 'custom' && (!params.date_from || !params.date_to)) {
        setLoading(false);
        return;
      }
      const { data } = await getUserCashboxes(params);
      const items: CashboxRow[] = data.items || [];
      setList(items);
      setMine(data.mine || null);
      setCompany(data.company || { entries_count: 0, total_amount: 0 });
      setSelectedId((current) => {
        if (current && items.some((row) => row.id === current)) return current;
        return data.mine?.id || items[0]?.id || null;
      });
    } catch {
      setList([]);
      setMine(null);
      setCompany({ entries_count: 0, total_amount: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, [periodMode, dateFrom, dateTo]);

  useEffect(() => {
    if (!selectedId) {
      setEntries([]);
      setSelected(null);
      return;
    }
    const loadEntries = async () => {
      setLoadingEntries(true);
      try {
        const { data } = await getUserCashbox(selectedId, periodParams());
        setSelected(data.cashbox || null);
        setEntries(data.entries || []);
      } catch {
        setSelected(null);
        setEntries([]);
      } finally {
        setLoadingEntries(false);
      }
    };
    loadEntries();
  }, [selectedId, periodMode, dateFrom, dateTo]);

  const myTotal = mine?.total_amount ?? 0;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Caixa</h1>
          <p className="mt-1 text-sm text-gray-500">
            Baixa manual entra no caixa do operador e no caixa geral da empresa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['current', 'custom'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPeriodMode(m)}
              className={`rounded-md px-3 py-1.5 text-sm ${
                periodMode === m ? 'bg-[#DC2626] text-white' : 'btn-neutral'
              }`}
            >
              {m === 'current' ? 'Mes atual' : 'Personalizado'}
            </button>
          ))}
        </div>
      </div>

      {periodMode === 'custom' && (
        <div className="mb-4 flex flex-wrap gap-3 provix-card">
          <div>
            <label className="mb-1 block text-xs text-gray-500">Data inicial</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">Data final</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a]"
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            <StatCard label="Meu caixa" value={fmtBRL(myTotal)} accent="green" />
            <StatCard
              label="Caixa da empresa (baixas manuais)"
              value={fmtBRL(company.total_amount)}
              accent="default"
            />
          </div>

          {isAdmin && list.length > 0 && (
            <div className="provix-card mb-6 overflow-x-auto">
              <h2 className="mb-3 text-lg font-semibold">Caixas dos operadores</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs uppercase text-gray-500 dark:border-gray-800">
                    <th className="px-3 py-2">Operador</th>
                    <th className="px-3 py-2 text-right">Recebimentos</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedId(row.id)}
                      className={`cursor-pointer border-b border-gray-100 dark:border-gray-800 ${
                        selectedId === row.id ? 'bg-[#DC2626]/10' : 'hover:bg-gray-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <td className="px-3 py-2">{row.user_name}</td>
                      <td className="px-3 py-2 text-right">{row.entries_count}</td>
                      <td className="px-3 py-2 text-right font-medium">{fmtBRL(row.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="provix-card overflow-x-auto">
            <h2 className="mb-3 text-lg font-semibold">
              {selected ? `Movimentacoes — ${selected.user_name}` : 'Movimentacoes'}
            </h2>
            {loadingEntries ? (
              <div className="flex justify-center py-10">
                <Loader2 className="animate-spin text-gray-400" size={24} />
              </div>
            ) : entries.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-500">
                Nenhuma baixa manual neste periodo.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs uppercase text-gray-500 dark:border-gray-800">
                    <th className="px-3 py-2">Data</th>
                    <th className="px-3 py-2">Cliente</th>
                    <th className="px-3 py-2">Fatura</th>
                    <th className="px-3 py-2">Forma</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((row) => (
                    <tr key={row.id} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="px-3 py-2 whitespace-nowrap">
                        {fmtDate(row.created_at.slice(0, 10))} {row.created_at.slice(11, 16)}
                      </td>
                      <td className="px-3 py-2">
                        {row.client_id ? (
                          <Link
                            href={`/clientes/${row.client_id}?tab=financeiro`}
                            className="text-[#DC2626] hover:underline"
                          >
                            {row.client_name}
                          </Link>
                        ) : (
                          row.client_name
                        )}
                      </td>
                      <td className="px-3 py-2">{row.invoice_id ? `#${row.invoice_id}` : '—'}</td>
                      <td className="px-3 py-2">
                        {METHOD_LABELS[row.payment_method] || row.payment_method}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-green-500">
                        {fmtBRL(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
