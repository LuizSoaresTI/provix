import api from './api';

export type GatewayAccountType = 'efi' | 'asaas' | 'sicoob' | 'internal' | 'lytex' | 'sicredi';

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
  x_api_key_configurada?: boolean;
  codigo_acesso_configurado?: boolean;
  webhook_token_configurado?: boolean;
  sicredi_cooperativa?: string | null;
  sicredi_posto?: string | null;
  sicredi_codigo_beneficiario?: string | null;
  sicredi_tipo_cobranca?: 'HIBRIDO' | 'NORMAL' | null;
  qr_validade_apos_vencimento_dias?: number | null;
  reabrir_fatura_estorno?: boolean;
  migracao_boletos_habilitada?: boolean;
};

export const GATEWAY_TYPE_LABELS: Record<GatewayAccountType, string> = {
  efi: 'Gerencianet Efi',
  asaas: 'Asaas',
  sicoob: 'Sicoob',
  internal: 'Cobranca Interna',
  lytex: 'Lytex',
  sicredi: 'Sicredi',
};

export const GATEWAY_TYPE_ORDER: GatewayAccountType[] = ['efi', 'asaas', 'sicoob', 'internal', 'lytex', 'sicredi'];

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

export const createGatewayAccountJson = (data: Record<string, unknown>) =>
  api.post<GatewayAccountDetail>('/isp/gateways/accounts', data);

export type SicrediConexao = { ok: boolean; ambiente: 'sandbox' | 'producao'; mensagem: string };

export type SicrediWebhookStatus = {
  contratado: boolean;
  url_mascarada: string | null;
  url_status: string | null;
  contrato_status: string | null;
};

export type SicrediMonitorAlerta = {
  data: string;
  invoice_id: number;
  cliente_nome: string | null;
  mensagem: string;
};

export type SicrediMonitor = {
  alertas: SicrediMonitorAlerta[];
  webhooks: {
    recebidos_7d: number;
    processados_7d: number;
    pendentes: number;
    com_erro: number;
    ultimo_recebido_em: string | null;
  };
  conciliacao: { ultima_baixa_em: string | null };
};

export const testSicrediConnection = (id: number) =>
  api.post<SicrediConexao>(`/isp/gateways/accounts/${id}/sicredi/test-connection`);

export const getSicrediWebhookStatus = (id: number) =>
  api.get<SicrediWebhookStatus>(`/isp/gateways/accounts/${id}/sicredi/webhook/status`);

export const registerSicrediWebhook = (id: number, substituir = false) =>
  api.post(`/isp/gateways/accounts/${id}/sicredi/webhook/register`, { substituir });

export const getSicrediMonitor = (id: number) =>
  api.get<SicrediMonitor>(`/isp/gateways/accounts/${id}/sicredi/monitor`);

export function urlAtualConflito409(err: unknown): string | null {
  const res = (err as { response?: { status?: number; data?: { message?: unknown; url_atual?: unknown } } })
    .response;
  if (res?.status !== 409) return null;
  const corpo = res.data?.message;
  if (corpo && typeof corpo === 'object' && 'url_atual' in corpo) {
    const url = (corpo as { url_atual?: unknown }).url_atual;
    return typeof url === 'string' ? url : '';
  }
  if (typeof res.data?.url_atual === 'string') return res.data.url_atual;
  return '';
}
