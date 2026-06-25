'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, Loader2, Package, QrCode } from 'lucide-react';
import {
  STOCK_ITEM_STATUS_LABELS,
  type ContractStockEntry,
} from '@/lib/stock-api';
import StockTombamentoQrLabel from '@/components/stock/StockTombamentoQrLabel';
import { StockModal } from '@/components/stock/StockUi';
import type { StockPendingCollectionAlertInfo } from '@/lib/stock-pending-collection.util';
import StockInstallGeoLink from '@/components/stock/StockInstallGeoLink';
import { hasInstallGeo } from '@/lib/stock-geo-display.util';

export type StockEquipmentRowData = {
  entry: ContractStockEntry;
  contractLabel?: string;
};

function fmtDateTime(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('pt-BR');
}

function fmtDate(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('pt-BR');
}

function columnCount(
  showRemovedAt?: boolean,
  showContractColumn?: boolean,
  showGeoColumn?: boolean,
) {
  return 7 + (showContractColumn ? 1 : 0) + (showRemovedAt ? 1 : 0) + (showGeoColumn ? 1 : 0);
}

function pendingAlertMessage(info: StockPendingCollectionAlertInfo) {
  const date = fmtDate(info.contract_status_changed_at);
  if (info.contract_status === 'suspended') {
    return (
      <>
        Equipamento nao recolhido — contrato suspenso em <strong>{date}</strong>
      </>
    );
  }
  return (
    <>
      Equipamento nao recolhido — contrato cancelado em <strong>{date}</strong>
    </>
  );
}

function StockPendingCollectionAlert({
  info,
  colSpan,
}: {
  info: StockPendingCollectionAlertInfo;
  colSpan: number;
}) {
  return (
    <tr className="border-b border-amber-500/20 bg-amber-500/10">
      <td colSpan={colSpan} className="px-3 py-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{pendingAlertMessage(info)}</span>
          </div>
          <Link
            href={`/estoque/leitura?codigo=${encodeURIComponent(info.tombamento_code)}`}
            className="shrink-0 text-sm font-medium text-[#DC2626] hover:underline"
          >
            Registrar devolucao na leitura rapida
          </Link>
        </div>
      </td>
    </tr>
  );
}

function StockEquipmentRow({
  entry,
  contractLabel,
  showRemovedAt,
  showContractColumn,
  showGeoColumn,
  pendingInfo,
  onShowQr,
}: {
  entry: ContractStockEntry;
  contractLabel?: string;
  showRemovedAt?: boolean;
  showContractColumn?: boolean;
  showGeoColumn?: boolean;
  pendingInfo?: StockPendingCollectionAlertInfo;
  onShowQr: (entry: ContractStockEntry) => void;
}) {
  const statusLabel =
    STOCK_ITEM_STATUS_LABELS[entry.item.status] || entry.item.status;
  const cols = columnCount(showRemovedAt, showContractColumn, showGeoColumn);

  return (
    <>
      {pendingInfo && (
        <StockPendingCollectionAlert info={pendingInfo} colSpan={cols} />
      )}
      <tr className="border-b border-gray-100 last:border-0 dark:border-gray-800">
      {showContractColumn && (
        <td className="p-3 text-sm text-gray-500">{contractLabel || '—'}</td>
      )}
      <td className="p-3 font-medium">{entry.product.name}</td>
      <td className="p-3 text-gray-500">{entry.product.category || '—'}</td>
      <td className="p-3 font-mono text-xs">
        <button
          type="button"
          onClick={() => onShowQr(entry)}
          className="text-[#DC2626] hover:underline"
        >
          {entry.item.tombamento_code}
        </button>
      </td>
      <td className="p-3 font-mono text-xs text-gray-500">
        {entry.item.serial_number || '—'}
      </td>
      <td className="p-3 text-gray-500">{fmtDateTime(entry.link.installed_at)}</td>
      {showGeoColumn && (
        <td className="p-3">
          <StockInstallGeoLink
            latitude={entry.link.install_latitude}
            longitude={entry.link.install_longitude}
            showCoords={false}
          />
        </td>
      )}
      {showRemovedAt && (
        <td className="p-3 text-gray-500">{fmtDateTime(entry.link.removed_at)}</td>
      )}
      <td className="p-3">
        <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-xs text-blue-400">
          {statusLabel}
        </span>
      </td>
      <td className="p-3">
        <button
          type="button"
          onClick={() => onShowQr(entry)}
          className="inline-flex items-center gap-1 text-xs text-[#DC2626] hover:underline"
        >
          <QrCode size={12} />
          Ver QR Code
        </button>
      </td>
    </tr>
    </>
  );
}

type TableProps = {
  rows: StockEquipmentRowData[];
  showRemovedAt?: boolean;
  showContractColumn?: boolean;
  pendingByLinkId?: Record<number, StockPendingCollectionAlertInfo>;
  emptyMessage: string;
};

export function StockEquipmentTable({
  rows,
  showRemovedAt = false,
  showContractColumn = false,
  pendingByLinkId,
  emptyMessage,
}: TableProps) {
  const [qrEntry, setQrEntry] = useState<ContractStockEntry | null>(null);
  const showGeoColumn = rows.some(({ entry }) =>
    hasInstallGeo(entry.link.install_latitude, entry.link.install_longitude),
  );

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white px-6 py-10 text-center dark:border-gray-800 dark:bg-[#111111]">
        <Package className="mx-auto mb-2 text-gray-400" size={32} />
        <p className="text-sm text-gray-500">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <>
      <div className="provix-table-wrap">
        <table className="provix-table">
          <thead>
            <tr>
              {showContractColumn && <th>Contrato</th>}
              <th>Produto</th>
              <th>Categoria</th>
              <th>Tombamento</th>
              <th>Numero de serie</th>
              <th>Instalado em</th>
              {showGeoColumn && <th>Localizacao</th>}
              {showRemovedAt && <th>Removido em</th>}
              <th>Status</th>
              <th>Acoes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ entry, contractLabel }) => (
              <StockEquipmentRow
                key={`${entry.link.id}-${entry.item.id}`}
                entry={entry}
                contractLabel={contractLabel}
                showRemovedAt={showRemovedAt}
                showContractColumn={showContractColumn}
                showGeoColumn={showGeoColumn}
                pendingInfo={pendingByLinkId?.[entry.link.id]}
                onShowQr={setQrEntry}
              />
            ))}
          </tbody>
        </table>
      </div>

      <StockModal
        open={!!qrEntry}
        title="QR Code do equipamento"
        onClose={() => setQrEntry(null)}
      >
        {qrEntry && (
          <StockTombamentoQrLabel
            itemId={qrEntry.item.id}
            tombamentoCode={qrEntry.item.tombamento_code}
            productName={qrEntry.product.name}
            serialNumber={qrEntry.item.serial_number}
          />
        )}
      </StockModal>
    </>
  );
}

export function StockEquipmentLoading() {
  return (
    <div className="flex justify-center py-12">
      <Loader2 className="animate-spin text-gray-400" size={28} />
    </div>
  );
}
