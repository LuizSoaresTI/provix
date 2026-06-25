'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import {
  getContractStock,
  getPendingCollectionReport,
  type ContractStockResponse,
} from '@/lib/stock-api';
import { buildPendingCollectionMap } from '@/lib/stock-pending-collection.util';
import type { StockPendingCollectionAlertInfo } from '@/lib/stock-pending-collection.util';
import {
  StockEquipmentLoading,
  StockEquipmentTable,
} from '@/components/stock/StockEquipmentTable';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

export default function ContractStockTab({ contractId }: { contractId: string }) {
  const { canView, loading: permLoading } = useStockPermission();
  const [data, setData] = useState<ContractStockResponse | null>(null);
  const [pendingByLinkId, setPendingByLinkId] = useState<
    Record<number, StockPendingCollectionAlertInfo>
  >({});
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [stockRes, pendingRes] = await Promise.all([
        getContractStock(contractId),
        getPendingCollectionReport({
          contract_id: Number(contractId),
          limit: 200,
          page: 1,
        }).catch(() => ({ data: { rows: [], total: 0 } })),
      ]);
      setData(stockRes.data);
      const pendingRows = pendingRes.data?.rows || [];
      setPendingByLinkId(buildPendingCollectionMap(pendingRows));
      setPendingCount(pendingRes.data?.total || pendingRows.length);
    } catch {
      setData({ contract_id: +contractId, installed: [], history: [] });
      setPendingByLinkId({});
      setPendingCount(0);
    } finally {
      setLoading(false);
    }
  }, [contractId]);

  useEffect(() => {
    if (!canView) return;
    load();
  }, [load, canView]);

  if (permLoading) return <StockEquipmentLoading />;

  if (!canView) {
    return <StockAccessDenied />;
  }

  if (loading) return <StockEquipmentLoading />;

  const installed = (data?.installed || []).map((entry) => ({ entry }));
  const history = (data?.history || []).map((entry) => ({ entry }));

  return (
    <div className="space-y-6">
      {pendingCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">
              {pendingCount} equipamento(s) pendente(s) de recolhimento neste contrato
            </p>
            <Link
              href="/estoque/relatorios/pendentes-recolhimento"
              className="mt-1 inline-block text-[#DC2626] hover:underline"
            >
              Ver relatorio de pendentes de recolhimento
            </Link>
          </div>
        </div>
      )}

      <div>
        <h3 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-200">
          Equipamentos instalados ({installed.length})
        </h3>
        <StockEquipmentTable
          rows={installed}
          pendingByLinkId={pendingByLinkId}
          emptyMessage="Nenhum equipamento de estoque vinculado a este contrato."
        />
      </div>

      {history.length > 0 && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-gray-500">
            Historico de equipamentos ({history.length})
          </h3>
          <StockEquipmentTable
            rows={history}
            showRemovedAt
            emptyMessage="Nenhum equipamento no historico."
          />
        </div>
      )}
    </div>
  );
}
