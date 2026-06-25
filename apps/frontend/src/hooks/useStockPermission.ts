'use client';

import type { StockItemAction } from '@/lib/stock-api';
import { hasModulePermission } from '@/lib/permissions';
import { useAuth } from './useAuth';

export function useStockPermission() {
  const { permissions, loading } = useAuth();

  return {
    loading,
    permissions,
    canView: hasModulePermission(permissions, 'stock', 'view'),
    canCreate: hasModulePermission(permissions, 'stock', 'create'),
    canEdit: hasModulePermission(permissions, 'stock', 'edit'),
    canDelete: hasModulePermission(permissions, 'stock', 'delete'),
    canRunAction: (action: StockItemAction) => {
      if (action === 'baixar') {
        return hasModulePermission(permissions, 'stock', 'delete');
      }
      return hasModulePermission(permissions, 'stock', 'edit');
    },
  };
}
