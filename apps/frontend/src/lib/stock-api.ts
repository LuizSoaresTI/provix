import api from './api';

export type StockItemAction =
  | 'enviar_tecnico'
  | 'transferir_local'
  | 'instalar_cliente'
  | 'devolver_estoque'
  | 'marcar_defeito'
  | 'baixar';

export type StockItemScanAction = {
  key: StockItemAction;
  label: string;
};

export type StockInstallationEpisode = {
  link_id: number;
  contract_id: number;
  client_id: number;
  client_name: string;
  contract_status: string;
  pppoe_username: string | null;
  installed_at: string;
  removed_at: string | null;
  is_active: boolean;
  install_latitude: string | null;
  install_longitude: string | null;
};

export type StockItemScanData = {
  item: {
    id: number;
    product_id: number;
    serial_number: string | null;
    tombamento_code: string;
    status: string;
    current_location_id: number | null;
    current_technician_id: number | null;
    notes: string | null;
  };
  product: {
    id: number;
    name: string;
    internal_code: string | null;
    category: string | null;
    manufacturer: string | null;
  } | null;
  current_location: { id: number; name: string; city: string | null } | null;
  current_technician: { id: number; name: string; email?: string; phone?: string } | null;
  current_contract: {
    contract_id: number;
    client_name: string;
    pppoe_username: string | null;
    status: string;
  } | null;
  public_url: string;
  actions: StockItemScanAction[];
  installation_history?: StockInstallationEpisode[];
  ultimo_cliente?: StockInstallationEpisode | null;
};

export type StockAcaoPayload = {
  tombamento_code?: string;
  item_id?: number;
  action: StockItemAction;
  destination_location_id?: number;
  destination_technician_id?: number;
  contract_id?: number;
  notes?: string;
  latitude?: number;
  longitude?: number;
};

export const STOCK_ITEM_STATUS_LABELS: Record<string, string> = {
  em_estoque: 'Em estoque',
  com_tecnico: 'Com tecnico',
  instalado_cliente: 'Instalado no cliente',
  com_defeito: 'Com defeito',
  devolvido_fornecedor: 'Devolvido ao fornecedor',
  baixado: 'Baixado',
};

export function actionNeedsLocation(action: StockItemAction): boolean {
  return ['transferir_local', 'devolver_estoque'].includes(action);
}

export function actionNeedsTechnician(action: StockItemAction): boolean {
  return action === 'enviar_tecnico';
}

export function actionNeedsContract(action: StockItemAction): boolean {
  return action === 'instalar_cliente';
}

export const getStockItemByTombamento = (code: string) =>
  api.get<StockItemScanData>(`/estoque/itens/tombamento/${encodeURIComponent(code)}`);

export const executeStockAction = (data: StockAcaoPayload) =>
  api.post('/estoque/movimentacoes/acao', data);

export type StockEntradaPayload = {
  product_id: number;
  movement_type: 'entrada_compra' | 'entrada_correcao';
  location_id: number;
  quantity?: number;
  serial_numbers?: string[];
  notes?: string;
  occurred_at?: string;
};

export type StockEntradaResult = {
  type: 'serial' | 'quantity';
  quantity: number;
  items?: Array<{
    id: number;
    tombamento_code: string;
    serial_number: string | null;
  }>;
  movement?: Record<string, unknown>;
  movements?: Array<Record<string, unknown>>;
};

export const registerStockEntrada = (data: StockEntradaPayload) =>
  api.post<StockEntradaResult>('/estoque/movimentacoes/entrada', data);

export const fetchStockItemQrCode = (itemId: number) =>
  api.get<Blob>(`/estoque/itens/${itemId}/qrcode`, { responseType: 'blob' });

export type ContractStockEntry = {
  link: {
    id: number;
    contract_id: number;
    stock_item_id: number;
    installed_at: string;
    removed_at: string | null;
    install_latitude: string | null;
    install_longitude: string | null;
    created_at: string;
  };
  item: {
    id: number;
    product_id: number;
    serial_number: string | null;
    tombamento_code: string;
    status: string;
    current_location_id: number | null;
    current_technician_id: number | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
  };
  product: {
    id: number;
    internal_code: string | null;
    name: string;
    barcode: string | null;
    category: string | null;
    manufacturer: string | null;
    unit_of_measure: string;
    tracks_serial: boolean | number;
  };
};

export type ContractStockResponse = {
  contract_id: number;
  installed: ContractStockEntry[];
  history: ContractStockEntry[];
};

export const getContractStock = (contractId: number | string) =>
  api.get<ContractStockResponse>(`/isp/contracts/${contractId}/estoque`);

export const STOCK_MOVEMENT_TYPE_LABELS: Record<string, string> = {
  entrada_compra: 'Entrada — compra',
  entrada_correcao: 'Entrada — correcao',
  entrada_devolucao_cliente: 'Entrada — devolucao cliente',
  entrada_devolucao_tecnico: 'Entrada — devolucao tecnico',
  saida_correcao: 'Saida — correcao',
  saida_tecnico: 'Saida — tecnico',
  saida_cliente: 'Saida — cliente',
  saida_baixa: 'Saida — baixa',
  transferencia: 'Transferencia',
};

export type StockBalanceRow = {
  location_id: number;
  location_name: string;
  product_id: number;
  product_name: string;
  category: string | null;
  unit_of_measure: string;
  tracks_serial: boolean;
  quantity: number;
  min_stock_alert: number | null;
  below_minimum: boolean;
};

export type StockMovementRow = {
  id: number;
  movement_type: string;
  occurred_at: string;
  quantity: string | null;
  notes: string | null;
  tombamento_code: string | null;
  serial_number: string | null;
  product_name: string | null;
  origin_location_name: string | null;
  destination_location_name: string | null;
  destination_technician_name: string | null;
  performed_by_name: string | null;
  client_name: string | null;
  contract_id: number | null;
};

export type PaginatedReport<T> = {
  rows: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export const getStockBalanceReport = (params?: {
  location_id?: number;
  product_id?: number;
  page?: number;
  limit?: number;
}) => api.get<PaginatedReport<StockBalanceRow>>('/estoque/relatorios/saldo', { params });

export type PendingCollectionRow = {
  link_id: number;
  stock_item_id: number;
  product_id: number;
  product_name: string;
  serial_number: string | null;
  tombamento_code: string;
  item_status: string;
  client_id: number;
  client_name: string;
  contract_id: number;
  contract_status: string;
  contract_status_changed_at: string;
  days_since_status_change: number;
};

export type PendingCollectionSort = 'days_desc' | 'days_asc';

export const getPendingCollectionReport = (params?: {
  page?: number;
  limit?: number;
  client_id?: number;
  contract_id?: number;
  sort?: PendingCollectionSort;
}) =>
  api.get<PaginatedReport<PendingCollectionRow>>(
    '/estoque/relatorios/pendentes-recolhimento',
    { params },
  );

export const getStockMovementsReport = (params?: {
  date_from?: string;
  date_to?: string;
  movement_type?: string;
  product_id?: number;
  location_id?: number;
  contract_id?: number;
  page?: number;
  limit?: number;
}) =>
  api.get<PaginatedReport<StockMovementRow>>('/estoque/relatorios/movimentacoes', {
    params,
  });

export type StockLocationType = 'almoxarifado_central' | 'escritorio_local' | 'outro';

export type StockLocation = {
  id: number;
  name: string;
  type: StockLocationType;
  city: string | null;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
};

export type StockProduct = {
  id: number;
  internal_code: string | null;
  name: string;
  barcode: string | null;
  category: string | null;
  manufacturer: string | null;
  model: string | null;
  unit_cost: string | null;
  unit_price: string | null;
  unit_of_measure: string;
  tracks_serial: boolean | number;
  min_stock_alert: number | null;
  default_location_id: number | null;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
};

export type StockLocationPayload = {
  name: string;
  type?: StockLocationType;
  city?: string;
  is_active?: boolean;
};

export type StockProductPayload = {
  internal_code?: string;
  name: string;
  barcode?: string;
  category?: string;
  manufacturer?: string;
  model?: string;
  unit_cost?: number;
  unit_price?: number;
  unit_of_measure?: string;
  tracks_serial?: boolean;
  min_stock_alert?: number;
  default_location_id?: number | null;
  is_active?: boolean;
};

export type StockProductFilters = {
  nome?: string;
  categoria?: string;
  ativo?: string;
};

export const getStockLocations = () => api.get<StockLocation[]>('/estoque/locais');

export const getStockLocation = (id: number) =>
  api.get<StockLocation>(`/estoque/locais/${id}`);

export const createStockLocation = (data: StockLocationPayload) =>
  api.post<StockLocation>('/estoque/locais', data);

export const updateStockLocation = (id: number, data: Partial<StockLocationPayload>) =>
  api.patch<StockLocation>(`/estoque/locais/${id}`, data);

export const inactivateStockLocation = (id: number) =>
  api.delete<StockLocation>(`/estoque/locais/${id}`);

export const getStockProducts = (filters?: StockProductFilters) =>
  api.get<StockProduct[]>('/estoque/produtos', { params: filters });

export const getStockProduct = (id: number) =>
  api.get<StockProduct>(`/estoque/produtos/${id}`);

export const createStockProduct = (data: StockProductPayload) =>
  api.post<StockProduct>('/estoque/produtos', data);

export const updateStockProduct = (id: number, data: Partial<StockProductPayload>) =>
  api.patch<StockProduct>(`/estoque/produtos/${id}`, data);

export const inactivateStockProduct = (id: number) =>
  api.delete<StockProduct>(`/estoque/produtos/${id}`);

export const LOCATION_TYPE_LABELS: Record<StockLocationType, string> = {
  almoxarifado_central: 'Almoxarifado Central',
  escritorio_local: 'Escritorio Local',
  outro: 'Outro',
};

export function isActiveFlag(value: boolean | number | undefined): boolean {
  return value === true || value === 1;
}
