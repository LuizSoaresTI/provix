import { StockItemStatus } from './stock-item.entity';
import { StockMovementType } from './stock-movement.entity';

export type StockItemAction =
  | 'enviar_tecnico'
  | 'transferir_local'
  | 'instalar_cliente'
  | 'devolver_estoque'
  | 'marcar_defeito'
  | 'baixar';

export const STOCK_ITEM_ACTION_LABELS: Record<StockItemAction, string> = {
  enviar_tecnico: 'Enviar para tecnico',
  transferir_local: 'Transferir para outro local',
  instalar_cliente: 'Instalar em cliente',
  devolver_estoque: 'Devolver ao estoque',
  marcar_defeito: 'Marcar como defeito',
  baixar: 'Baixar item',
};

export const ACTIONS_BY_STATUS: Record<StockItemStatus, StockItemAction[]> = {
  em_estoque: ['enviar_tecnico', 'transferir_local', 'instalar_cliente'],
  com_tecnico: ['devolver_estoque', 'instalar_cliente'],
  instalado_cliente: ['devolver_estoque', 'marcar_defeito'],
  com_defeito: ['devolver_estoque', 'baixar'],
  devolvido_fornecedor: ['baixar'],
  baixado: [],
};

export function getMovementTypeForAction(
  action: StockItemAction,
  fromStatus: StockItemStatus,
): StockMovementType {
  switch (action) {
    case 'enviar_tecnico':
      return 'saida_tecnico';
    case 'transferir_local':
      return 'transferencia';
    case 'instalar_cliente':
      return 'saida_cliente';
    case 'marcar_defeito':
      return 'saida_correcao';
    case 'baixar':
      return 'saida_baixa';
    case 'devolver_estoque':
      if (fromStatus === 'com_tecnico') return 'entrada_devolucao_tecnico';
      if (fromStatus === 'instalado_cliente') return 'entrada_devolucao_cliente';
      if (fromStatus === 'com_defeito') return 'entrada_correcao';
      throw new Error(`devolver_estoque invalido para status ${fromStatus}`);
    default:
      throw new Error(`Acao desconhecida: ${action}`);
  }
}

export function getTargetStatus(
  action: StockItemAction,
  fromStatus: StockItemStatus,
): StockItemStatus {
  switch (action) {
    case 'enviar_tecnico':
      return 'com_tecnico';
    case 'transferir_local':
      return 'em_estoque';
    case 'instalar_cliente':
      return 'instalado_cliente';
    case 'devolver_estoque':
      return 'em_estoque';
    case 'marcar_defeito':
      return 'com_defeito';
    case 'baixar':
      return 'baixado';
    default:
      throw new Error(`Acao desconhecida: ${action}`);
  }
}

export function assertActionAllowed(
  status: StockItemStatus,
  action: StockItemAction,
): void {
  if (!ACTIONS_BY_STATUS[status]?.includes(action)) {
    throw new Error(
      `Acao "${STOCK_ITEM_ACTION_LABELS[action]}" nao permitida para item com status "${status}"`,
    );
  }
}
