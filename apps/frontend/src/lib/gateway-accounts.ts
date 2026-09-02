import api from './api';

export type GatewayAccountType = 'efi' | 'asaas' | 'sicoob' | 'internal' | 'lytex';

export type GatewayAccountListItem = {
  id: number;
  gateway: GatewayAccountType;
  apelido: string | null;
  pix_holder_name?: string | null;
  sandbox: boolean;
  active: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type GatewayAccountDetail = GatewayAccountListItem & {
  auto_boleto?: boolean;
  auto_boleto_months?: number;
  block_days_after_due?: number;
  client_id?: string;
  pix_key?: string | null;
  pix_holder_name?: string | null;
  pix_cert_path?: string | null;
  cert_configured?: boolean;
  api_key_preview?: string | null;
  sicoob_numero_cooperativa?: string | null;
  sicoob_numero_conta?: string | null;
  sicoob_conta_cedente?: string | null;
  sicoob_numero_contrato_cobranca?: string | null;
  sicoob_pix_key?: string | null;
  sicoob_cert_path?: string | null;
  fine_percent?: number | null;
  daily_interest_percent?: number | null;
  webhook_urls?: Record<string, string>;
  warning?: string;
};

export const GATEWAY_TYPE_LABELS: Record<GatewayAccountType, string> = {
  efi: 'Gerencianet Efi',
  asaas: 'Asaas',
  sicoob: 'Sicoob',
  internal: 'Cobranca Interna',
  lytex: 'Lytex',
};

export const GATEWAY_TYPE_ORDER: GatewayAccountType[] = ['efi', 'asaas', 'sicoob', 'internal', 'lytex'];

export function extractApiError(err: unknown, fallback = 'Erro na operacao'): string {
  const apiErr = err as { response?: { data?: { message?: string | string[] } } };
  const msg = apiErr.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export const listGatewayAccounts = (type?: GatewayAccountType) =>
  api.get<GatewayAccountListItem[]>('/isp/gateways/accounts', {
    params: type ? { type } : undefined,
  });

export const getGatewayAccount = (id: number) =>
  api.get<GatewayAccountDetail>(`/isp/gateways/accounts/${id}`);

export const createGatewayAccount = (data: FormData) =>
  api.post<GatewayAccountDetail>('/isp/gateways/accounts', data, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export const updateGatewayAccount = (id: number, data: FormData) =>
  api.put<GatewayAccountDetail>(`/isp/gateways/accounts/${id}`, data, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export const updateGatewayAccountJson = (id: number, data: Record<string, unknown>) =>
  api.put<GatewayAccountDetail>(`/isp/gateways/accounts/${id}`, data);

export const setDefaultGatewayAccount = (id: number) =>
  api.post<GatewayAccountDetail>(`/isp/gateways/accounts/${id}/set-default`);

export const toggleGatewayAccountActive = (id: number) =>
  api.post<GatewayAccountDetail & { warning?: string }>(`/isp/gateways/accounts/${id}/toggle-active`);

export const deleteGatewayAccount = (id: number) =>
  api.delete<{ id: number; deleted: boolean; warning?: string | null }>(`/isp/gateways/accounts/${id}`);
