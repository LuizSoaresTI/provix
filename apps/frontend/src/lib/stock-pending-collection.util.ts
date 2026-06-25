import type { PendingCollectionRow } from '@/lib/stock-api';

export type StockPendingCollectionAlertInfo = {
  contract_status: string;
  contract_status_changed_at: string;
  tombamento_code: string;
};

export function buildPendingCollectionMap(
  items: PendingCollectionRow[],
): Record<number, StockPendingCollectionAlertInfo> {
  const map: Record<number, StockPendingCollectionAlertInfo> = {};
  for (const item of items) {
    map[item.link_id] = {
      contract_status: item.contract_status,
      contract_status_changed_at: item.contract_status_changed_at,
      tombamento_code: item.tombamento_code,
    };
  }
  return map;
}
