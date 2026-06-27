'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getCashflow } from '@/lib/api';
import { currentMonth, fmtBRL, previousMonth } from '@/lib/company-finance-utils';
import { StatCard } from '@/components/company-finance/CompanyFinanceUi';
import { OpenInvoicesByNasWidget } from '@/components/company-finance/OpenInvoicesByNasWidget';

type CashflowData = {
  period: { from: string; to: string };
  income: {
    client_invoices: number;
    accounts_receivable: number;
    manual_transactions: number;
    total: number;
  };
  expense: {
    accounts_payable: number;
    financing_installments: number;
    manual_transactions: number;
    total: number;
  };
  balance: number;
};

export default function EmpresaDashboardPage() {
  const [periodMode, setPeriodMode] = useState<'current' | 'previous' | 'custom'>('current');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [data, setData] = useState<CashflowData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      let params: Record<string, string> = {};
      if (periodMode === 'current') params = { month: currentMonth() };
      else if (periodMode === 'previous') params = { month: previousMonth() };
      else if (dateFrom && dateTo) params = { date_from: dateFrom, date_to: dateTo };
      else {
        setLoading(false);
        return;
      }
      const { data: res } = await getCashflow(params);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [periodMode, dateFrom, dateTo]);

  const balancePositive = (data?.balance ?? 0) >= 0;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Financeiro da Empresa</h1>
        <div className="flex flex-wrap gap-2">
          {(['current', 'previous', 'custom'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPeriodMode(m)}
              className={`rounded-md px-3 py-1.5 text-sm ${
                periodMode === m ? 'bg-[#DC2626] text-white' : 'btn-neutral'
              }`}
            >
              {m === 'current' ? 'Mes atual' : m === 'previous' ? 'Mes anterior' : 'Personalizado'}
            </button>
          ))}
        </div>
      </div>

      {periodMode === 'custom' && (
        <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <div>
            <label className="mb-1 block text-xs text-gray-500">Data inicial</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a]" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">Data final</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a]" />
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : data ? (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <StatCard label="Total de Entradas" value={fmtBRL(data.income.total)} accent="green" />
            <StatCard label="Total de Saidas" value={fmtBRL(data.expense.total)} accent="red" />
            <StatCard
              label="Saldo do Periodo"
              value={fmtBRL(data.balance)}
              accent={balancePositive ? 'green' : 'red'}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
              <h2 className="mb-4 text-lg font-semibold text-green-500">Entradas</h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-gray-500">Faturas de clientes pagas</dt><dd>{fmtBRL(data.income.client_invoices)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">Contas a receber baixadas</dt><dd>{fmtBRL(data.income.accounts_receivable)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">Lancamentos de entrada</dt><dd>{fmtBRL(data.income.manual_transactions)}</dd></div>
                <div className="flex justify-between border-t border-gray-200 pt-2 font-bold dark:border-gray-800">
                  <dt>TOTAL ENTRADAS</dt><dd className="text-green-500">{fmtBRL(data.income.total)}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
              <h2 className="mb-4 text-lg font-semibold text-red-500">Saidas</h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-gray-500">Contas a pagar baixadas</dt><dd>{fmtBRL(data.expense.accounts_payable)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">Parcelas de financiamento</dt><dd>{fmtBRL(data.expense.financing_installments)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">Lancamentos de saida</dt><dd>{fmtBRL(data.expense.manual_transactions)}</dd></div>
                <div className="flex justify-between border-t border-gray-200 pt-2 font-bold dark:border-gray-800">
                  <dt>TOTAL SAIDAS</dt><dd className="text-red-500">{fmtBRL(data.expense.total)}</dd>
                </div>
              </dl>
            </div>
          </div>

          <OpenInvoicesByNasWidget />

          <p className="mt-4 text-xs text-gray-500">
            Periodo: {new Date(data.period.from).toLocaleDateString('pt-BR')} a {new Date(data.period.to).toLocaleDateString('pt-BR')}
          </p>
        </>
      ) : (
        <p className="text-center text-gray-500">Selecione um periodo valido para visualizar o fluxo de caixa.</p>
      )}
    </div>
  );
}
