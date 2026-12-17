'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IoArrowForwardOutline, IoFileTrayOutline, IoSyncOutline } from 'react-icons/io5';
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

  return (
    <div className="provix-panel flex h-full flex-col justify-between">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title text-[15px] font-semibold">
          Clientes sem Fatura
        </div>
        <Link href={REPORT_HREF} className="provix-panel-link">
          <span>Ver relatório</span>
          <IoArrowForwardOutline size={13} />
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-8">
          <IoSyncOutline size={22} className="animate-spin text-gray-400" />
        </div>
      ) : !hasAlert ? (
        <div className="flex flex-1 flex-col items-center justify-center py-5 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5F6F8] text-gray-400 dark:bg-white/[0.06] dark:text-white/40">
            <IoFileTrayOutline size={20} />
          </div>
          <p className="text-[13px] font-medium text-gray-500 dark:text-white/55">
            Nenhum cliente sem fatura pendente
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div>
            <div className="text-[36px] font-bold leading-none tracking-tight text-amber-600 tabular-nums dark:text-amber-400">
              {totalClients}
            </div>
            <p className="mt-1.5 text-[13px] text-gray-500 dark:text-white/55">
              cliente{totalClients === 1 ? '' : 's'} sem boleto gerado
              {totalContracts > 0
                ? ` · ${totalContracts} contrato${totalContracts === 1 ? '' : 's'}`
                : ''}
            </p>
          </div>

          {pops.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pops.map((row) => (
                <Link
                  key={row.pop_id || row.pop_name}
                  href={`${REPORT_HREF}?pop_id=${row.pop_id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#F9FAFB] px-3 py-1.5 text-xs transition-colors hover:border-amber-400/60 hover:bg-amber-50/40 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-amber-500/40"
                >
                  <span className="font-semibold uppercase text-gray-800 dark:text-white/90">
                    {row.pop_name}
                  </span>
                  <span className="text-gray-400">—</span>
                  <span className="font-medium text-gray-600 dark:text-white/65">
                    {row.clients} cliente{row.clients === 1 ? '' : 's'}
                    {row.contracts > 0
                      ? ` · ${row.contracts} contrato${row.contracts === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
