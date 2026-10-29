import api from './api';

export const getInvoices = (params?: object) => api.get('/isp/invoices', { params });
export const getInvoice = (id: string) => api.get(`/isp/invoices/${id}`);
export const getInvoiceBoletoPdf = (id: string) => api.get(`/isp/invoices/${id}/boleto-pdf`);
export const getInvoiceStats = () => api.get('/isp/invoices/stats');
export const generateInvoice = (data: object) => api.post('/isp/invoices/generate', data);
export const createAgreement = (data: object) => api.post('/isp/invoices/agreement', data);
export const generateBatch = (referenceMonth: string) => api.post('/isp/invoices/generate-batch', { referenceMonth });
export const payInvoice = (id: string, data: object) => api.patch(`/isp/invoices/${id}/pay`, data);
export const cancelInvoice = (id: string, reason: string) =>
  api.patch(`/isp/invoices/${id}/cancel`, { reason });
export const updateOverdue = () => api.patch('/isp/invoices/update-overdue');

export type EfiImportPreviewRow = {
  row_index: number;
  raw: Record<string, unknown>;
  nome: string | null;
  documento: string | null;
  document_normalized: string | null;
  client: { id: number; name: string; cpf_cnpj: string } | null;
  contract: { id: number; status: string | null } | null;
  status_raw: string;
  status_mapped: string;
  warnings: string[];
  proposed: {
    client_id: number | null;
    contract_id: number | null;
    reference_month: string | null;
    amount: number | null;
    total: number | null;
    discount: number;
    fine: number;
    interest: number;
    status: string;
    due_date: string | null;
    gateway: string;
    gateway_charge_id: string | null;
    boleto_barcode: string | null;
    paid_at: string | null;
    payment_method: string;
    notes: string;
  };
  can_import: boolean;
};

export type EfiImportPreviewResponse = {
  headers: string[];
  total_rows: number;
  importable_rows: number;
  rows: EfiImportPreviewRow[];
};

export type EfiImportCommitLine = {
  row_index?: number;
  client_id: number;
  contract_id: number;
  gateway_charge_id: string;
  reference_month: string;
  amount: number;
  total: number;
  discount: number;
  fine: number;
  interest: number;
  status: 'pending' | 'paid' | 'overdue' | 'cancelled';
  due_date: string;
  boleto_barcode?: string | null;
  paid_at?: string | null;
};

export const previewEfiImport = (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post<EfiImportPreviewResponse>('/isp/invoices/import-efi/preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const commitEfiImport = (lines: EfiImportCommitLine[]) =>
  api.post('/isp/invoices/import-efi/commit', { lines });
