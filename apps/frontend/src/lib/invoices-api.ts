import api from './api';

export const getInvoices = (params?: object) => api.get('/isp/invoices', { params });
export const getInvoice = (id: string) => api.get(`/isp/invoices/${id}`);
export const getInvoiceStats = () => api.get('/isp/invoices/stats');
export const generateInvoice = (data: object) => api.post('/isp/invoices/generate', data);
export const generateBatch = (referenceMonth: string) => api.post('/isp/invoices/generate-batch', { referenceMonth });
export const payInvoice = (id: string, data: object) => api.patch(`/isp/invoices/${id}/pay`, data);
export const cancelInvoice = (id: string) => api.patch(`/isp/invoices/${id}/cancel`);
export const updateOverdue = () => api.patch('/isp/invoices/update-overdue');
