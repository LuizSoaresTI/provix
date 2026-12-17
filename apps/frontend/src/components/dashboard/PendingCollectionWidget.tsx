'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IoArrowForwardOutline, IoSyncOutline } from 'react-icons/io5';
import { getPendingCollectionReport } from '@/lib/stock-api';

function countByStatus(rows: { contract_status: string }[]) {
  let cancelled = 0;
  let suspended = 0;
  for (const row of rows) {
    if (row.contract_status === 'suspended') suspended += 1;
    else cancelled += 1;
  }
  return { cancelled, suspended };
}

function breakdownLabel(cancelled: number, suspended: number) {
  const parts: string[] = [];
  if (suspended > 0) {
    parts.push(`${suspended} suspenso${suspended === 1 ? '' : 's'}`);
  }
  if (cancelled > 0) {
    parts.push(`${cancelled} cancelado${cancelled === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}

export function PendingCollectionWidget() {
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [cancelled, setCancelled] = useState(0);
  const [suspended, setSuspended] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const preview = await getPendingCollectionReport({ page: 1, limit: 1 });
        const totalCount = preview.data.total || 0;
        setTotal(totalCount);

        if (totalCount === 0) {
          setCancelled(0);
          setSuspended(0);
          return;
        }

        const { data } = await getPendingCollectionReport({
          page: 1,
          limit: Math.min(totalCount, 200),
        });
        const counts = countByStatus(data.rows || []);
        setCancelled(counts.cancelled);
        setSuspended(counts.suspended);
      } catch {
        setTotal(0);
        setCancelled(0);
        setSuspended(0);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const hasPending = total > 0;

  return (
    <div className="provix-panel flex h-full flex-col justify-between">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title text-[15px] font-semibold">
          Equipamento Pendente de Recolhimento
        </div>
        <Link href="/estoque/relatorios/pendentes-recolhimento" className="provix-panel-link">
          <span>Ver relatório completo</span>
          <IoArrowForwardOutline size={13} />
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-8">
          <IoSyncOutline size={22} className="animate-spin text-gray-400" />
        </div>
      ) : !hasPending ? (
        <div className="flex flex-1 items-center justify-center py-6">
          <p className="text-center text-sm provix-label">
            Nenhum equipamento pendente de recolhimento
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center">
          <div className="text-[40px] font-bold leading-none tracking-tight text-amber-600 tabular-nums dark:text-amber-400">
            {total}
          </div>
          <p className="mt-2.5 text-[13px] font-medium text-gray-600 dark:text-white/65">
            {breakdownLabel(cancelled, suspended) || `${total} equipamento(s)`} · aguardando devolução
          </p>
          <p className="mt-2 text-xs text-gray-400 dark:text-white/40">
            Equipamentos vinculados a contratos cancelados ou suspensos que precisam retornar ao estoque.
          </p>
        </div>
      )}
    </div>
  );
}
