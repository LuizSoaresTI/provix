'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { getDashboardClientesSemFatura } from '@/lib/isp-api';

type PopRow = {
  pop_id: number;
  pop_name: string;
  clients: number;
  contracts: number;
};

type Summary = {
  total_clients: number;
  total_contracts: number;
  by_pop: PopRow[];
};

const REPORT_HREF = '/relatorios/financeiro/clientes-sem-fatura';

export function ClientsWithoutInvoiceWidget() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Summary | null>(null);

  useEffect(() => {
    getDashboardClientesSemFatura()
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const totalClients = data?.total_clients ?? 0;
  const totalContracts = data?.total_contracts ?? 0;
  const pops = data?.by_pop ?? [];
  const hasAlert = totalClients > 0;
  const borderClass = hasAlert ? 'border-amber-500/50' : 'border-gray-200 dark:border-gray-800';

  return (
    <div className={`provix-panel h-full ${borderClass}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title">
          <AlertTriangle
            size={16}
            className={hasAlert ? 'text-amber-500' : 'text-[#F97316]'}
          />
          Clientes sem Fatura
        </div>
        <Link href={REPORT_HREF} className="provix-panel-link">
          Ver relatorio
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : !hasAlert ? (
        <p className="py-4 text-center text-sm provix-label">
          Todos os contratos ativos possuem fatura gerada
        </p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-3xl font-bold text-amber-600">{totalClients}</div>
              <p className="mt-1 text-sm provix-label">
                cliente{totalClients === 1 ? '' : 's'} sem boleto gerado
                {totalContracts !== totalClients
                  ? ` · ${totalContracts} contrato${totalContracts === 1 ? '' : 's'}`
                  : ''}
              </p>
            </div>
            <p className="text-xs provix-label">
              Sem titulos, titulos sem boleto ou somente cancelados
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pops.map((row) => (
              <Link
                key={row.pop_id || row.pop_name}
                href={`${REPORT_HREF}?pop_id=${row.pop_id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:opacity-90"
              >
                <span className="font-medium truncate" style={{ color: 'var(--foreground)' }}>
                  {row.pop_name}
                </span>
                <span className="text-xs text-amber-600">
                  {row.clients} cliente{row.clients === 1 ? '' : 's'}
                  {row.contracts !== row.clients
                    ? ` · ${row.contracts} contrato${row.contracts === 1 ? '' : 's'}`
                    : ''}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
