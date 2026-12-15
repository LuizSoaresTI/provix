import api from './api';

export type MessagingChannel = 'sms' | 'whatsapp';

export type MessagingDriver = 'http_generic' | 'rd_nexus';

export type HttpGenericConfig = {
  url: string;
  method?: 'GET' | 'POST' | 'PUT';
  set_to?: string;
  set_msg?: string;
  set_contrato?: string;
  set_link?: string;
  set_pdf?: string;
  set_invoice_id?: string;
  headers?: Record<string, string>;
};

export type MessagingConfig = {
  id: number;
  channel: MessagingChannel;
  driver: MessagingDriver | string;
  apelido: string | null;
  interval_seconds: number;
  active: boolean;
  is_default: boolean;
  is_default_fallback: boolean;
  purpose_billing: boolean;
  purpose_occurrence: boolean;
  purpose_password_recovery: boolean;
  normalize_message: boolean;
  created_at: string;
  updated_at: string;
};

export type MessagingConfigDetail = MessagingConfig & {
  config: HttpGenericConfig;
};

export type MessagingAlertRule = {
  id: number;
  messaging_config_id: number;
  description: string;
  days_offset: number;
  message_template: string;
  contract_statuses: string;
  weekdays: string | null;
  pop_ids: string | null;
  attach_boleto: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
  config?: {
    apelido: string | null;
    driver: string;
    active: boolean;
  };
};

export type MessagingAlertRunSummary = {
  rulesProcessed: number;
  rulesSkippedWeekday: number;
  invoicesEvaluated: number;
  sent: number;
  skippedNoPhone: number;
  skippedActivePromise: number;
  skippedDedup: number;
  errors: number;
};

export type MessagingTestSendResult = {
  success: boolean;
  providerResponse: string;
  logId: number;
  status: 'queued' | 'sent' | 'failed';
  message: string;
};

export const MESSAGING_CHANNELS: MessagingChannel[] = ['sms', 'whatsapp'];

export const MESSAGING_DRIVERS: MessagingDriver[] = ['http_generic', 'rd_nexus'];

/** Drivers disponiveis por canal — extensivel quando houver drivers especificos. */
export const MESSAGING_DRIVERS_BY_CHANNEL: Record<MessagingChannel, MessagingDriver[]> = {
  sms: ['http_generic'],
  whatsapp: ['http_generic', 'rd_nexus'],
};

export function getDriversForChannel(channel: MessagingChannel): MessagingDriver[] {
  return MESSAGING_DRIVERS_BY_CHANNEL[channel] ?? MESSAGING_DRIVERS;
}

export const MESSAGING_DRIVER_LABELS: Record<string, string> = {
  http_generic: 'HTTP Generico',
  rd_nexus: 'Chat RD-Nexus',
};

export const RD_NEXUS_TEMPLATE_EXAMPLE =
  '#fatura_vencimento|{cliente}|{idcontrato}';

export const RD_NEXUS_BILLING_TEMPLATE_EXAMPLE =
  '#alerta_de_cobranca|{cliente1}|{idcontrato}|{valor_desc}|{vencimento_original}|{link_cobranca}';

export const MESSAGING_CHANNEL_LABELS: Record<MessagingChannel, string> = {
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};

export function extractApiError(err: unknown, fallback = 'Erro na operacao'): string {
  const apiErr = err as { response?: { data?: { message?: string | string[] } } };
  const msg = apiErr.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export const listMessagingConfigs = (channel?: MessagingChannel) =>
  api.get<MessagingConfig[]>('/isp/messaging/configs', {
    params: channel ? { channel } : undefined,
  });

export const getMessagingConfig = (id: number) =>
  api.get<MessagingConfigDetail>(`/isp/messaging/configs/${id}`);

export type CreateMessagingConfigPayload = {
  channel?: MessagingChannel;
  driver: string;
  apelido?: string;
  config: HttpGenericConfig;
  interval_seconds?: number;
  active?: boolean;
  purpose_billing?: boolean;
  purpose_occurrence?: boolean;
  purpose_password_recovery?: boolean;
  normalize_message?: boolean;
};

export type UpdateMessagingConfigPayload = Partial<
  Omit<CreateMessagingConfigPayload, 'driver' | 'channel'>
>;

export const createMessagingConfig = (data: CreateMessagingConfigPayload) =>
  api.post<MessagingConfigDetail>('/isp/messaging/configs', data);

export const updateMessagingConfig = (id: number, data: UpdateMessagingConfigPayload) =>
  api.put<MessagingConfigDetail>(`/isp/messaging/configs/${id}`, data);

export const toggleMessagingConfigActive = (id: number) =>
  api.post<MessagingConfigDetail>(`/isp/messaging/configs/${id}/toggle-active`);

export const setDefaultMessagingConfig = (id: number) =>
  api.post<MessagingConfigDetail>(`/isp/messaging/configs/${id}/set-default`);

export const deleteMessagingConfig = (id: number) =>
  api.delete<{ id: number; deleted: boolean; warning?: string | null }>(
    `/isp/messaging/configs/${id}`,
  );

export const testSendMessagingConfig = (
  id: number,
  data: { to: string; message: string; contract_id?: number },
) => api.post<MessagingTestSendResult>(`/isp/messaging/configs/${id}/test-send`, data);

export const listAlertRules = (activeOnly?: boolean) =>
  api.get<MessagingAlertRule[]>('/isp/messaging/alert-rules', {
    params: activeOnly ? { active: 'true' } : undefined,
  });

export const getAlertRule = (id: number) =>
  api.get<MessagingAlertRule>(`/isp/messaging/alert-rules/${id}`);

export type CreateAlertRulePayload = {
  messaging_config_id: number;
  description: string;
  days_offset: number;
  message_template: string;
  contract_statuses?: string;
  weekdays?: string | null;
  pop_ids?: string | null;
  attach_boleto?: boolean;
  active?: boolean;
};

export type UpdateAlertRulePayload = Partial<CreateAlertRulePayload>;

export const createAlertRule = (data: CreateAlertRulePayload) =>
  api.post<MessagingAlertRule>('/isp/messaging/alert-rules', data);

export const updateAlertRule = (id: number, data: UpdateAlertRulePayload) =>
  api.put<MessagingAlertRule>(`/isp/messaging/alert-rules/${id}`, data);

export const deleteAlertRule = (id: number) =>
  api.delete<{ id: number; description: string; deleted: boolean }>(
    `/isp/messaging/alert-rules/${id}`,
  );

export const runAlertsNow = () =>
  api.post<MessagingAlertRunSummary>('/isp/messaging/alert-rules/run-now');

export const runAlertRuleNow = (id: number) =>
  api.post<MessagingAlertRunSummary>(`/isp/messaging/alert-rules/${id}/run-now`);

export type MessagingLogStatus = 'queued' | 'sent' | 'failed';

export type MessagingLogPurpose =
  | 'billing'
  | 'manual'
  | 'bulk'
  | 'occurrence'
  | 'password_recovery';

export type MessagingLogItem = {
  id: number;
  messaging_config_id: number | null;
  alert_rule_id: number | null;
  purpose: string;
  contract_id: number | null;
  invoice_id: number | null;
  client_id: number | null;
  destination: string;
  message: string;
  status: MessagingLogStatus;
  provider_response: string | null;
  created_at: string;
  apelido: string | null;
  alert_rule_description: string | null;
};

export type MessagingLogListResponse = {
  items: MessagingLogItem[];
  total: number;
  page: number;
  limit: number;
};

export type MessagingLogListParams = {
  page?: number;
  limit?: number;
  status?: string;
  purpose?: string;
  messaging_config_id?: number;
  date_from?: string;
  date_to?: string;
  search?: string;
};

export const listMessagingLogs = (params?: MessagingLogListParams) =>
  api.get<MessagingLogListResponse>('/isp/messaging/logs', { params });

export type SendInvoicePdfResult =
  | {
      alreadySent: true;
      alreadySentAt: string;
    }
  | {
      alreadySent?: false;
      success: boolean;
      channel: MessagingChannel | string;
      apelido: string | null;
      logId: number;
      status: 'queued' | 'sent' | 'failed';
      message: string;
      providerResponse?: string;
    };

export const sendInvoicePdf = (invoiceId: number, force = false) =>
  api.post<SendInvoicePdfResult>('/isp/messaging/send-invoice-pdf', {
    invoice_id: invoiceId,
    ...(force ? { force: true } : {}),
  });

export type BulkCampaignStatus =
  | 'draft'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'cancelled';

export type BulkRecipientStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export type BulkRecipient = {
  id: number;
  campaign_id: number;
  contract_id: number;
  client_id: number;
  destination: string;
  client_name: string;
  status: BulkRecipientStatus;
  skip_reason: string | null;
  messaging_log_id: number | null;
  created_at: string;
  processed_at: string | null;
};

export type BulkCampaign = {
  id: number;
  messaging_config_id: number;
  description: string;
  message_template: string;
  contract_statuses: string;
  pop_ids: string | null;
  status: BulkCampaignStatus;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  created_by_id: number | null;
  created_by_name: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  pending_count?: number;
  skipped_on_create?: number;
  recipients?: {
    items: BulkRecipient[];
    total: number;
    page: number;
    limit: number;
  };
};

export type BulkCampaignPreview = {
  total: number;
  withPhone: number;
  withoutPhone: number;
  sample: Array<{
    client_name: string;
    phone: string | null;
    contract_id: number;
  }>;
};

export type BulkCampaignListResponse = {
  items: BulkCampaign[];
  total: number;
  page: number;
  limit: number;
};

export const previewBulkCampaign = (data: {
  contract_statuses: string;
  pop_ids?: string;
}) => api.post<BulkCampaignPreview>('/isp/messaging/bulk-campaigns/preview', data);

export const createBulkCampaign = (data: {
  messaging_config_id: number;
  description: string;
  message_template: string;
  contract_statuses: string;
  pop_ids?: string;
}) => api.post<BulkCampaign>('/isp/messaging/bulk-campaigns', data);

export const listBulkCampaigns = (params?: { page?: number; limit?: number }) =>
  api.get<BulkCampaignListResponse>('/isp/messaging/bulk-campaigns', { params });

export const getBulkCampaign = (
  id: number,
  params?: { page?: number; limit?: number },
) => api.get<BulkCampaign>(`/isp/messaging/bulk-campaigns/${id}`, { params });

export const cancelBulkCampaign = (id: number) =>
  api.post<BulkCampaign>(`/isp/messaging/bulk-campaigns/${id}/cancel`);

export const processBulkCampaignNow = (id: number) =>
  api.post<{
    trigger: string;
    providers: number;
    campaignsProcessed: number;
    sent: number;
    failed: number;
    skipped: number;
  }>(`/isp/messaging/bulk-campaigns/${id}/process-now`);

/** Formata days_offset para exibicao na tabela. */
export function formatDaysOffsetLabel(daysOffset: number): string {
  if (daysOffset === 0) return 'No dia do vencimento';
  if (daysOffset < 0) {
    const n = Math.abs(daysOffset);
    return `${n} dia${n === 1 ? '' : 's'} antes`;
  }
  return `${daysOffset} dia${daysOffset === 1 ? '' : 's'} depois`;
}

/** Converte UI antes/depois + dias absolutos para days_offset do backend. */
export function toDaysOffset(absDays: number, direction: 'before' | 'after'): number {
  const n = Math.max(0, Math.floor(absDays));
  return direction === 'before' ? -n : n;
}

/** Converte days_offset do backend para UI. */
export function fromDaysOffset(daysOffset: number): {
  absDays: number;
  direction: 'before' | 'after';
} {
  if (daysOffset <= 0) {
    return { absDays: Math.abs(daysOffset), direction: 'before' };
  }
  return { absDays: daysOffset, direction: 'after' };
}

export const CONTRACT_STATUS_OPTIONS = [
  { value: 'active', label: 'Ativo' },
  { value: 'suspended', label: 'Suspenso' },
  { value: 'cancelled', label: 'Cancelado' },
  { value: 'inactive', label: 'Inativo' },
] as const;

export const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Domingo' },
  { value: '2', label: 'Segunda-feira' },
  { value: '3', label: 'Terca-feira' },
  { value: '4', label: 'Quarta-feira' },
  { value: '5', label: 'Quinta-feira' },
  { value: '6', label: 'Sexta-feira' },
  { value: '7', label: 'Sabado' },
] as const;

export function joinCsv(values: string[]): string | null {
  const filtered = values.map((v) => v.trim()).filter(Boolean);
  return filtered.length ? filtered.join(',') : null;
}

export function splitCsv(value: string | null | undefined): string[] {
  if (!value?.trim()) return [];
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}
