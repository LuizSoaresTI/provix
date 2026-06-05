import axios from 'axios';
import { getToken, removeToken } from './auth';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      removeToken();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  },
);

export default api;

export const getAsaasConfig = () => api.get('/isp/gateways/asaas/config');

export const saveAsaasConfig = (data: {
  sandbox: boolean;
  api_key: string;
  auto_boleto?: boolean;
  auto_boleto_months?: number;
  block_days_after_due?: number;
}) => api.post('/isp/gateways/asaas/config', data);

export const getInternalConfig = () => api.get('/isp/gateways/internal/config');

export const saveInternalConfig = (data: {
  pix_key: string;
  pix_key_type?: 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';
  merchant_name: string;
  merchant_city: string;
  fine_percent?: number;
  daily_interest_percent?: number;
}) => api.post('/isp/gateways/internal/config', data);

export const getCompanySettings = () => api.get('/isp/company/settings');

export const saveCompanySettings = (data: Record<string, unknown>) =>
  api.post('/isp/company/settings', data);

export const uploadCompanyLogo = (file: File, print = false) => {
  const fd = new FormData();
  fd.append('file', file);
  return api.post(print ? '/isp/company/logo-print' : '/isp/company/logo', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const generateHybridBoleto = (clientId: string, invoiceId: string) =>
  api.post(`/isp/clients/${clientId}/billing/${invoiceId}/hybrid-boleto`);

export const getClientBilling = (clientId: string, contractId?: string) =>
  api.get(`/isp/clients/${clientId}/billing${contractId ? `?contract_id=${contractId}` : ''}`);

export const generateClientPix = (
  clientId: string,
  data: { invoice_id: string; gateway: string },
) => api.post(`/isp/clients/${clientId}/billing/pix`, data);

export const generateClientBoleto = (
  clientId: string,
  data: { invoice_id: string; gateway: string },
) => api.post(`/isp/clients/${clientId}/billing/boleto`, data);

export const manualPayInvoice = (clientId: string, invoiceId: string, paidAt?: string) =>
  api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/manual-pay`, { paid_at: paidAt });

export const getInvoiceReceipt = (clientId: string, invoiceId: string) =>
  api.get(`/isp/clients/${clientId}/billing/${invoiceId}/receipt`);

export const updateInvoiceDueDate = (clientId: string, invoiceId: string, dueDate: string) =>
  api.patch(`/isp/clients/${clientId}/billing/${invoiceId}/update-due-date`, { due_date: dueDate });
