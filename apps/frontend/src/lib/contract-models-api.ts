import api from './api';

export const getContractModels = () => api.get('/isp/contract-models');
export const getContractModel = (id: string) => api.get(`/isp/contract-models/${id}`);
export const createContractModel = (data: object) => api.post('/isp/contract-models', data);
export const updateContractModel = (id: string, data: object) => api.patch(`/isp/contract-models/${id}`, data);
export const toggleContractModel = (id: string) => api.patch(`/isp/contract-models/${id}/toggle`);
export const generateContractPdf = (contractId: string) =>
  api.get(`/isp/contract-models/generate-pdf/${contractId}`, { responseType: 'blob' });
