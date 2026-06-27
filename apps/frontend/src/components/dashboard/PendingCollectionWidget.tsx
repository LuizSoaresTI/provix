'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, PackageSearch } from 'lucide-react';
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
  if (cancelled > 0) {
    parts.push(`${cancelled} cancelado${cancelled === 1 ? '' : 's'}`);
  }
  if (suspended > 0) {
    parts.push(`${suspended} suspenso${suspended === 1 ? '' : 's'}`);
  }
  return parts.join(', ');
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
  const borderClass = hasPending
    ? 'border-amber-500/40'
    : 'border-gray-200 dark:border-gray-800';

  return (
    <div className={`provix-panel ${borderClass}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title">
          <PackageSearch
            size={16}
            className={hasPending ? 'text-amber-500' : 'text-[#F97316]'}
          />
          Equipamento Pendente de Recolhimento
        </div>
        <Link href="/estoque/relatorios/pendentes-recolhimento" className="provix-panel-link">
          Ver relatorio completo
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : !hasPending ? (
        <p className="py-4 text-center text-sm provix-label">
          Nenhum equipamento pendente de recolhimento
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div
              className="text-3xl font-bold"
              style={{ color: hasPending ? '#d97706' : 'var(--foreground)' }}
            >
              {total}
            </div>
            <p className="mt-1 text-sm provix-label">
              {breakdownLabel(cancelled, suspended) || `${total} equipamento(s) pendente(s)`}
            </p>
          </div>
          <p className="text-xs provix-label">
            Equipamentos vinculados a contratos cancelados ou suspensos aguardando devolucao
          </p>
        </div>
      )}
    </div>
  );
}
