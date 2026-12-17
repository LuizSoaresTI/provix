import axios from 'axios';
import { getToken, removeToken } from './auth';

const SRV_DEV_HOST = '170.233.123.26';

/**
 * Nao altera NEXT_PUBLIC_API_URL (continua https://app.provixisp.com.br/api
 * no .env; deploy.sh recusa qualquer outro valor).
 * No browser, se o hostname for o IP do srv-dev, usa /api da mesma origem
 * (Apache -> backend :3001 local). Nunca dispara em app.provixisp.com.br.
 */
export function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.hostname === SRV_DEV_HOST) {
    return '/api';
  }
  return process.env.NEXT_PUBLIC_API_URL || '/api';
}

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined' && window.location.hostname === SRV_DEV_HOST) {
    config.baseURL = '/api';
  }
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function shouldSkipUnauthorizedRedirect(error: { config?: { url?: string } }): boolean {
  const url = String(error.config?.url || '');
  return /\/auth\/(super-admin|provider)\/login(?:\?|$)/.test(url)
    || /\/auth\/(super-admin|provider)\/2fa\/(activate|disable|regenerate-backup-codes|verify)(?:\?|$)/.test(
      url,
    )
    || /\/isp\/2fa\/(activate|disable|regenerate-backup-codes)(?:\?|$)/.test(url);
}

function userFacingMessage(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const message = (data as { message?: unknown }).message;
  if (typeof message === 'string' && message.trim()) return message.trim();
  if (Array.isArray(message)) {
    const text = message.map((item) => String(item || '').trim()).filter(Boolean).join(' ');
    return text || undefined;
  }
  return undefined;
}

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const data = error.response?.data;
    const text = userFacingMessage(data);
    if (text && data && typeof data === 'object') data.message = text;
    if (error.response?.status === 401 && !shouldSkipUnauthorizedRedirect(error)) {
      removeToken();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  },
);

export default api;

export const globalSearch = (query: string) =>
  api.get(`/isp/search?q=${encodeURIComponent(query)}`);

export type BillingSettings = {
  fine_percentage: number;
  interest_daily: number;
  skip_weekend_blocking?: boolean;
};

export const getBillingSettings = () =>
  api.get<BillingSettings>('/isp/invoices/billing-settings');

export const saveBillingSettings = (data: BillingSettings) =>
  api.post<BillingSettings>('/isp/invoices/billing-settings', data);

export const getChangePlanPreview = (contractId: number | string, newPlanId: number) =>
  api.get(`/isp/contracts/${contractId}/change-plan/preview?new_plan_id=${newPlanId}`);

export const changePlan = (
  contractId: number | string,
  data: { new_plan_id: number; cancel_pending_invoices: boolean },
) => api.post(`/isp/contracts/${contractId}/change-plan`, data);

export const getConfiguredGateways = () => api.get('/isp/gateways/configured');

export const getAsaasConfig = () => api.get('/isp/gateways/asaas/config');

export const saveAsaasConfig = (data: {
  sandbox: boolean;
  api_key: string;
  auto_boleto?: boolean;
  auto_boleto_months?: number;
  block_days_after_due?: number;
}) => api.post('/isp/gateways/asaas/config', data);

export const getSicoobConfig = () => api.get('/isp/gateways/sicoob/config');

export const saveSicoobConfig = (data: FormData) =>
  api.post('/isp/gateways/sicoob/config', data, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export const registerSicoobWebhook = () => api.post('/isp/gateways/sicoob/register-webhook');

export const registerSicoobWebhookBoleto = () =>
  api.post('/isp/gateways/sicoob/register-webhook-boleto');

export const getInternalConfig = () => api.get('/isp/gateways/internal/config');

export const saveInternalConfig = (data: {
  pix_key: string;
  pix_key_type?: 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';
  merchant_name: string;
  merchant_city: string;
  fine_percent?: number;
  daily_interest_percent?: number;
}) => api.post('/isp/gateways/internal/config', data);

export const getApiKeys = () => api.get('/isp/api-keys');

export const generateApiKey = (name: string) =>
  api.post('/isp/api-keys', { name });

export const revokeApiKey = (id: number) =>
  api.delete(`/isp/api-keys/${id}`);

export const getCompanySettings = () => api.get('/isp/company/settings');

export const saveCompanySettings = (data: Record<string, unknown>) =>
  api.post('/isp/company/settings', data);

export const uploadSignatureCertificate = (file: File, password: string) => {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('password', password);
  return api.post('/isp/company/signature-certificate', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const setSignatureModule = (enabled: boolean) =>
  api.post('/isp/company/signature-module', { enabled });

export type CompanyLogos = {
  logo_url?: string | null;
  logo_collapsed_url?: string | null;
  logo_print_url?: string | null;
};

export const uploadCompanyLogo = (file: File, kind: keyof CompanyLogos) => {
  const fd = new FormData();
  fd.append('file', file);
  const endpoint = { logo_url: 'logo', logo_collapsed_url: 'logo-collapsed', logo_print_url: 'logo-print' }[kind];
  return api.post<CompanyLogos>(`/isp/company/${endpoint}`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const generateHybridBoleto = (clientId: string, invoiceId: string | number) =>
  api.post(`/isp/clients/${clientId}/billing/${invoiceId}/hybrid-boleto`);

export const getHybridBoletoPdf = (clientId: string, invoiceId: string | number) =>
  api.get(`/isp/clients/${clientId}/billing/${invoiceId}/hybrid-boleto-pdf`, {
    responseType: 'blob',
  });

export const getClientBilling = (clientId: string, contractId?: string) =>
  api.get(`/isp/clients/${clientId}/billing${contractId ? `?contract_id=${contractId}` : ''}`);

export const getClientBillingInvoice = (clientId: string, invoiceId: string | number) =>
  api.get(`/isp/clients/${clientId}/billing/${invoiceId}`);

export const generateClientPix = (
  clientId: string,
  data: { invoice_id: string | number; gateway: string },
) => api.post(`/isp/clients/${clientId}/billing/pix`, data);

export const generateClientBoleto = (
  clientId: string,
  data: { invoice_id: string | number; gateway: string },
) => api.post(`/isp/clients/${clientId}/billing/boleto`, data);

export const manualPayInvoice = (
  clientId: string,
  invoiceId: string | number,
  data?: {
    paid_at?: string;
    payment_method: string;
    remove_interest?: boolean;
    split_cash_amount?: number;
    split_other_method?: string;
    split_other_amount?: number;
  },
) => api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/manual-pay`, data || {});

export const getInvoiceReceipt = (clientId: string, invoiceId: string | number) =>
  api.get(`/isp/clients/${clientId}/billing/${invoiceId}/receipt`);

export const updateInvoiceDueDate = (clientId: string, invoiceId: string | number, dueDate: string) =>
  api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/update-due-date`, { due_date: dueDate });

export const previewCarne = (contractId: string | number, months: number) =>
  api.get(`/isp/contracts/${contractId}/carne/preview?months=${months}`);

export const generateCarne = (contractId: string | number, months: number) =>
  api.post(`/isp/contracts/${contractId}/carne/generate`, { months });

export const getCarnePrintData = (contractId: string | number) =>
  api.get(`/isp/contracts/${contractId}/carne/print`);

export const getCarnePdf = (
  contractId: string | number,
  part: 'cover' | 'carne' = 'carne',
) =>
  api.get(`/isp/contracts/${contractId}/carne-pdf`, {
    responseType: 'blob',
    params: { part },
  });

export const printClientInvoicesPdf = (clientId: string, invoiceIds: Array<string | number>) =>
  api.post(
    `/isp/clients/${clientId}/billing/print-pdf`,
    { invoice_ids: invoiceIds.map((id) => Number(id)) },
    { responseType: 'blob' },
  );

export const searchFinancialInvoices = (query: string) =>
  api.get(`/isp/financial/invoices?q=${encodeURIComponent(query)}`);

export const cancelTitulo = (
  clientId: string | number,
  invoiceId: string | number,
  reason: string,
) => api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/cancel`, { reason });

export const uncancelTitulo = (
  clientId: string | number,
  invoiceId: string | number,
) => api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/uncancel`);

export const deleteInvoice = (clientId: string | number, invoiceId: string | number) =>
  api.delete(`/isp/clients/${clientId}/billing/${invoiceId}`);

export const getPaymentPromiseSettings = () => api.get('/isp/payment-promises/settings');

export const savePaymentPromiseSettings = (data: {
  promise_max_days: number;
  promise_max_per_month: number;
}) => api.patch('/isp/payment-promises/settings', data);

export const getActivePaymentPromises = () => api.get('/isp/payment-promises/active');

export const getPaymentPromisesByContract = (contractId: string | number) =>
  api.get(`/isp/payment-promises/contract/${contractId}`);

export const createPaymentPromise = (data: { invoice_id: number; promised_date: string }) =>
  api.post('/isp/payment-promises', data);

export const cancelPaymentPromise = (id: string | number) =>
  api.delete(`/isp/payment-promises/${id}`);

// --- Financeiro da Empresa (Modulo 12) ---

export const getFinCategories = (type?: string) =>
  api.get('/isp/company-finance/categories', { params: { type } });

export const getFinCategorySubtypes = (categoryId: number) =>
  api.get(`/isp/company-finance/categories/${categoryId}/subtypes`);

export const createFinCategory = (data: object) =>
  api.post('/isp/company-finance/categories', data);

export const updateFinCategory = (id: number, data: object) =>
  api.patch(`/isp/company-finance/categories/${id}`, data);

export const toggleFinCategory = (id: number) =>
  api.patch(`/isp/company-finance/categories/${id}/toggle`);

export const getAccountsPayable = (params?: object) =>
  api.get('/isp/company-finance/accounts-payable', { params });

export const getAccountsPayableStats = () =>
  api.get('/isp/company-finance/accounts-payable/stats');

export const createAccountPayable = (data: object) =>
  api.post('/isp/company-finance/accounts-payable', data);

export const updateAccountPayable = (id: number, data: object) =>
  api.patch(`/isp/company-finance/accounts-payable/${id}`, data);

export const payAccountPayable = (id: number, data: object) =>
  api.post(`/isp/company-finance/accounts-payable/${id}/pay`, data);

export const cancelAccountPayable = (id: number) =>
  api.post(`/isp/company-finance/accounts-payable/${id}/cancel`);

export const getAccountsReceivable = (params?: object) =>
  api.get('/isp/company-finance/accounts-receivable', { params });

export const getAccountsReceivableStats = () =>
  api.get('/isp/company-finance/accounts-receivable/stats');

export const createAccountReceivable = (data: object) =>
  api.post('/isp/company-finance/accounts-receivable', data);

export const updateAccountReceivable = (id: number, data: object) =>
  api.patch(`/isp/company-finance/accounts-receivable/${id}`, data);

export const receiveAccount = (id: number, data: object) =>
  api.post(`/isp/company-finance/accounts-receivable/${id}/receive`, data);

export const cancelAccountReceivable = (id: number) =>
  api.post(`/isp/company-finance/accounts-receivable/${id}/cancel`);

export const getTransactions = (params?: object) =>
  api.get('/isp/company-finance/transactions', { params });

export const createTransaction = (data: object) =>
  api.post('/isp/company-finance/transactions', data);

export const deleteTransaction = (id: number) =>
  api.delete(`/isp/company-finance/transactions/${id}`);

export const getFinancings = () =>
  api.get('/isp/company-finance/financing');

export const getFinancingStats = () =>
  api.get('/isp/company-finance/financing/stats');

export const getFinancing = (id: number) =>
  api.get(`/isp/company-finance/financing/${id}`);

export const createFinancing = (data: object) =>
  api.post('/isp/company-finance/financing', data);

export const payFinancingInstallment = (
  financingId: number,
  installmentId: number,
  data: object,
) => api.post(`/isp/company-finance/financing/${financingId}/installments/${installmentId}/pay`, data);

export const cancelFinancing = (id: number) =>
  api.post(`/isp/company-finance/financing/${id}/cancel`);

export const getCashflow = (params?: object) =>
  api.get('/isp/company-finance/cashflow', { params });

export const getUserCashboxes = (params?: { date_from?: string; date_to?: string }) =>
  api.get('/isp/company-finance/cashboxes', { params });

export const getUserCashbox = (
  id: number,
  params?: { date_from?: string; date_to?: string },
) => api.get(`/isp/company-finance/cashboxes/${id}`, { params });

export const getOpenInvoicesByNas = () =>
  api.get('/isp/company-finance/open-invoices-by-nas');

export const getOpenInvoicesDetailByNas = (params?: {
  nas_id?: number;
  status?: string;
  due_date_from?: string;
  due_date_to?: string;
}) => api.get('/isp/company-finance/open-invoices-detail-by-nas', { params });

// NFCom
export const getNfcomSettings = () =>
  api.get('/isp/nfcom/settings');

export const updateNfcomSettings = (data: Record<string, unknown>) =>
  api.patch('/isp/nfcom/settings', data);

export const uploadNfcomCertificado = (file: File, _senha: string) => {
  const fd = new FormData();
  fd.append('certificado', file);
  return api.post('/isp/nfcom/certificado', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getNfcomStatusServico = (ambiente: string) =>
  api.get(`/isp/nfcom/status-servico?ambiente=${ambiente}`);

export const getNfcomList = (params: {
  competencia?: string;
  status?: string;
  tipo?: string;
  pop_id?: string;
  sem_fatura?: boolean;
}) => {
  const query = new URLSearchParams();
  if (params.competencia) query.append('competencia', params.competencia);
  if (params.status) query.append('status', params.status);
  if (params.tipo) query.append('tipo', params.tipo);
  if (params.pop_id) query.append('pop_id', params.pop_id);
  if (params.sem_fatura) query.append('sem_fatura', '1');
  const qs = query.toString();
  return api.get(`/isp/nfcom${qs ? `?${qs}` : ''}`);
};

export const getNfcomResumo = (competencia: string) =>
  api.get(`/isp/nfcom/resumo?competencia=${encodeURIComponent(competencia)}`);

export const excluirNfcomRejeitadasSemFatura = (payload: {
  competencia: string;
  pop_id?: number;
}) => api.post('/isp/nfcom/excluir-rejeitadas-sem-fatura', payload);

export const getNfcomDetail = (id: number) => api.get(`/isp/nfcom/${id}`);

export const emitirNfcom = (invoiceId: number) =>
  api.post(`/isp/nfcom/emitir/${invoiceId}`);

export const emitirLoteNfcom = (competencia: string) =>
  api.post('/isp/nfcom/lote', { competencia });

export const getNfcomPendentesAprovacao = () =>
  api.get('/isp/nfcom/pendentes-aprovacao');

export const prepararNfcom = (invoiceId: number) =>
  api.post(`/isp/nfcom/preparar/${invoiceId}`);

export const prepararLoteNfcom = (competencia: string) =>
  api.post('/isp/nfcom/preparar-lote', { competencia });

export const aprovarNfcom = (id: number, dataEmissao?: string) =>
  api.post(`/isp/nfcom/${id}/aprovar`, dataEmissao ? { data_emissao: dataEmissao } : {});

export const aprovarLoteNfcom = (ids: number[], dataEmissao?: string) =>
  api.post('/isp/nfcom/aprovar-lote', dataEmissao ? { ids, data_emissao: dataEmissao } : { ids });

export const cancelarNfcom = (id: number, motivo: string) =>
  api.post(`/isp/nfcom/${id}/cancelar`, { motivo });

export const downloadNfcomXml = (id: number) =>
  api.get(`/isp/nfcom/${id}/xml`, { responseType: 'blob' });

export const downloadNfcomDanfe = (id: number) =>
  api.get(`/isp/nfcom/${id}/danfe`, { responseType: 'blob' });

export const downloadNfcomXmlsLote = (competencia: string) =>
  api.get(`/isp/nfcom/lote/${competencia}/xml`, { responseType: 'blob' });

export const getNfcomByInvoice = (invoiceId: number) =>
  api.get(`/isp/nfcom/invoice/${invoiceId}`);

// NFCom — Grupos Fiscais
export const getNfcomGruposFiscais = () =>
  api.get('/isp/nfcom/grupos-fiscais');

export const getNfcomGrupoFiscal = (id: number) =>
  api.get(`/isp/nfcom/grupos-fiscais/${id}`);

export const createNfcomGrupoFiscal = (data: Record<string, unknown>) =>
  api.post('/isp/nfcom/grupos-fiscais', data);

export const updateNfcomGrupoFiscal = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/nfcom/grupos-fiscais/${id}`, data);

export const deleteNfcomGrupoFiscal = (id: number) =>
  api.delete(`/isp/nfcom/grupos-fiscais/${id}`);

export const vincularGrupoFiscalPlano = (planoId: number, grupoId: number | null) =>
  api.patch(`/isp/nfcom/grupos-fiscais/plano/${planoId}/vincular`, { grupo_fiscal_id: grupoId });

export const vincularGrupoFiscalContrato = (contratoId: number, grupoId: number | null) =>
  api.patch(`/isp/nfcom/grupos-fiscais/contrato/${contratoId}/vincular`, { grupo_fiscal_id: grupoId });

export const resolverGrupoFiscalContrato = (contratoId: number) =>
  api.get(`/isp/nfcom/grupos-fiscais/resolver/${contratoId}`);
