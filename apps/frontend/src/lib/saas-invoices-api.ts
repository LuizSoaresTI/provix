import api from './api';

export const getSaasInvoices = (params?: object) => api.get('/saas/invoices', { params });
export const getSaasInvoice = (id: string) => api.get(`/saas/invoices/${id}`);
export const getSaasStats = () => api.get('/saas/invoices/stats');
export const generateSaasInvoice = (data: object) => api.post('/saas/invoices/generate', data);
export const paySaasInvoice = (id: string, data: object) => api.patch(`/saas/invoices/${id}/pay`, data);
export const cancelSaasInvoice = (id: string) => api.patch(`/saas/invoices/${id}/cancel`);

export const getSaasBillingConfig = () => api.get('/saas/billing-config');
export const saveSaasBillingConfig = (data: object) => api.post('/saas/billing-config', data);
export const getSaasInvoicePix = (id: string) => api.get(`/saas/invoices/${id}/pix`);
export const downloadSaasInvoicePdf = (id: string) =>
  api.get(`/saas/invoices/${id}/boleto-pdf`, { responseType: 'blob' });
