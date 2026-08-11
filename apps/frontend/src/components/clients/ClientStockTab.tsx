'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { getContractStock, getPendingCollectionReport } from '@/lib/stock-api';
import { buildPendingCollectionMap } from '@/lib/stock-pending-collection.util';
import {
  StockEquipmentLoading,
  StockEquipmentTable,
  type StockEquipmentRowData,
} from '@/components/stock/StockEquipmentTable';
import type { StockPendingCollectionAlertInfo } from '@/lib/stock-pending-collection.util';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

type ContractOption = {
  id: number | string;
  plan_name?: string;
  pppoe_username?: string | null;
  status?: string;
};

export default function ClientStockTab({
  clientId,
  contracts,
}: {
  clientId: string;
  contracts: ContractOption[];
}) {
  const { canView, loading: permLoading } = useStockPermission();
  const [installedRows, setInstalledRows] = useState<StockEquipmentRowData[]>([]);
  const [historyRows, setHistoryRows] = useState<StockEquipmentRowData[]>([]);
  const [pendingByLinkId, setPendingByLinkId] = useState<
    Record<number, StockPendingCollectionAlertInfo>
  >({});
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const contractLabel = (contract: ContractOption) => {
    const parts = [String(contract.id)];
    if (contract.plan_name) parts.push(contract.plan_name);
    if (contract.pppoe_username) parts.push(contract.pppoe_username);
    return parts.join(' — ');
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pendingRes, ...contractResults] = await Promise.all([
        getPendingCollectionReport({
          client_id: Number(clientId),
          limit: 200,
          page: 1,
        }).catch(() => ({ data: { rows: [], total: 0 } })),
        ...contracts.map(async (contract) => {
          try {
            const { data } = await getContractStock(contract.id);
            const label = contractLabel(contract);
            return {
              installed: (data.installed || []).map((entry) => ({
                entry,
                contractLabel: label,
              })),
              history: (data.history || []).map((entry) => ({
                entry,
                contractLabel: label,
              })),
            };
          } catch {
            return { installed: [], history: [] };
          }
        }),
      ]);

      const pendingRows = pendingRes.data?.rows || [];
      setPendingByLinkId(buildPendingCollectionMap(pendingRows));
      setPendingCount(pendingRes.data?.total || pendingRows.length);

      setInstalledRows(contractResults.flatMap((r) => r.installed));
      setHistoryRows(contractResults.flatMap((r) => r.history));
    } catch {
      setInstalledRows([]);
      setHistoryRows([]);
      setPendingByLinkId({});
      setPendingCount(0);
    } finally {
      setLoading(false);
    }
  }, [clientId, contracts]);

  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    load();
  }, [load, canView]);

  if (permLoading) return <StockEquipmentLoading />;

  if (!canView) {
    return <StockAccessDenied />;
  }

  if (loading) return <StockEquipmentLoading />;

  return (
    <div className="space-y-6">
      {pendingCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">
              {pendingCount} equipamento(s) pendente(s) de recolhimento neste cliente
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
          Equipamentos instalados ({installedRows.length})
        </h3>
        <StockEquipmentTable
          rows={installedRows}
          showContractColumn={contracts.length > 0}
          pendingByLinkId={pendingByLinkId}
          emptyMessage={
            contracts.length === 0
              ? 'Este cliente nao possui contratos cadastrados.'
              : 'Nenhum equipamento de estoque instalado nos contratos deste cliente.'
          }
        />
      </div>

      {historyRows.length > 0 && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-gray-500">
            Historico de equipamentos ({historyRows.length})
          </h3>
          <StockEquipmentTable
            rows={historyRows}
            showContractColumn
            showRemovedAt
            emptyMessage=""
          />
        </div>
      )}
    </div>
  );
}
