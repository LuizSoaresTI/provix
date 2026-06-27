'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Server } from 'lucide-react';
import { getOpenInvoicesByNas } from '@/lib/api';
import { fmtBRL } from '@/lib/company-finance-utils';

type NasSummary = {
  nas_id: number | null;
  nas_name: string;
  open_clients_count?: number;
  clients_count?: number;
  total_open: number;
  total_overdue: number;
};

export function OpenInvoicesByNasWidget() {
  const [items, setItems] = useState<NasSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getOpenInvoicesByNas()
      .then((r) => setItems(Array.isArray(r.data) ? r.data : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  const clientCount = (row: NasSummary) => row.open_clients_count ?? row.clients_count ?? 0;

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Faturas em Aberto por NAS</h2>
        <Link
          href="/relatorios/financeiro/faturas-por-nas"
          className="text-xs text-[#DC2626] hover:underline"
        >
          Ver relatorio completo
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">Nenhuma fatura em aberto no momento.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((row) => (
            <div
              key={String(row.nas_id ?? row.nas_name)}
              className="rounded-lg border border-gray-200 p-4 dark:border-gray-800 dark:bg-[#0a0a0a]"
            >
              <div className="mb-3 flex items-center gap-2">
                <Server size={16} className="text-gray-400" />
                <span className="font-medium">{row.nas_name || 'Sem NAS'}</span>
              </div>
              <p className="text-sm text-gray-500">
                Clientes com fatura em aberto: <span className="font-medium text-gray-300">{clientCount(row)}</span>
              </p>
              <p className="mt-1 text-sm">
                Total em aberto:{' '}
                <span className="font-semibold text-[#F97316]">{fmtBRL(row.total_open)}</span>
              </p>
              <p className="mt-1 text-sm">
                Total vencido:{' '}
                <span className="font-semibold text-red-500">{fmtBRL(row.total_overdue)}</span>
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
