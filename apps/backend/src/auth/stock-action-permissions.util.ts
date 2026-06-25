import { ForbiddenException } from '@nestjs/common';
import { StockItemAction } from '../isp/stock/stock-item-actions.constants';
import { PermissionAction } from './permissions.types';

const STOCK_ACTION_PERMISSION: Record<StockItemAction, PermissionAction> = {
  enviar_tecnico: 'edit',
  transferir_local: 'edit',
  instalar_cliente: 'edit',
  devolver_estoque: 'edit',
  marcar_defeito: 'edit',
  baixar: 'delete',
};

export function assertStockItemActionPermission(
  permissions: Record<string, unknown> | undefined,
  action: StockItemAction,
): void {
  const required = STOCK_ACTION_PERMISSION[action];
  const stockPerms = permissions?.stock as Record<string, boolean> | undefined;

  if (stockPerms?.[required] === true) {
    return;
  }

  throw new ForbiddenException(
    'Sem permissao para esta acao no modulo de estoque',
  );
}
