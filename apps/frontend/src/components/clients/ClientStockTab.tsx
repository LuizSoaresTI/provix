'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  IoArrowForwardOutline,
  IoCubeOutline,
  IoTimeOutline,
  IoWarningOutline,
} from 'react-icons/io5';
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
    <div className="space-y-5">
      {pendingCount > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300/60 bg-amber-50/70 px-4 py-3.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <IoWarningOutline size={18} className="mt-0.5 flex-shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              {pendingCount} equipamento(s) pendente(s) de recolhimento neste cliente
            </p>
            <Link
              href="/estoque/relatorios/pendentes-recolhimento"
              className="mt-1 inline-flex items-center gap-1 font-semibold text-primary-ink hover:underline"
            >
              <span>Ver relatório de pendentes de recolhimento</span>
              <IoArrowForwardOutline size={12} />
            </Link>
          </div>
        </div>
      )}

      <section className="provix-panel !p-6">
        <div className="mb-4 flex items-center gap-2">
          <IoCubeOutline size={17} className="text-gray-700 dark:text-white/80" />
          <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">
            Equipamentos instalados
          </h3>
          <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
            {installedRows.length}
          </span>
        </div>

        <StockEquipmentTable
          rows={installedRows}
          showContractColumn={contracts.length > 0}
          pendingByLinkId={pendingByLinkId}
          emptyMessage={
            contracts.length === 0
              ? 'Este cliente não possui contratos cadastrados.'
              : 'Nenhum equipamento de estoque instalado nos contratos deste cliente.'
          }
        />
      </section>

      {historyRows.length > 0 && (
        <section className="provix-panel !p-6">
          <div className="mb-4 flex items-center gap-2">
            <IoTimeOutline size={17} className="text-gray-700 dark:text-white/80" />
            <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">
              Histórico de equipamentos
            </h3>
            <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
              {historyRows.length}
            </span>
          </div>

          <StockEquipmentTable
            rows={historyRows}
            showContractColumn
            showRemovedAt
            emptyMessage=""
          />
        </section>
      )}
    </div>
  );
}
