import api from './api';

// --- Clientes ---
export const getClients = (params?: object) => api.get('/isp/clients', { params });
export const getClient = (id: string) => api.get(`/isp/clients/${id}`);
export const createClient = (data: object) => api.post('/isp/clients', data);
export const updateClient = (id: string, data: object) => api.patch(`/isp/clients/${id}`, data);
export const removeClient = (id: string) => api.delete(`/isp/clients/${id}`);
export const getClientStats = () => api.get('/isp/clients/stats');

// --- Planos de Serviço ---
export const getServicePlans = () => api.get('/isp/service-plans');
export const getServicePlan = (id: string) => api.get(`/isp/service-plans/${id}`);
export const createServicePlan = (data: object) => api.post('/isp/service-plans', data);
export const updateServicePlan = (id: string, data: object) => api.patch(`/isp/service-plans/${id}`, data);
export const toggleServicePlan = (id: string) => api.patch(`/isp/service-plans/${id}/toggle`);

// --- Contratos ---
export const getContracts = (params?: object) => api.get('/isp/contracts', { params });
export const getContract = (id: string) => api.get(`/isp/contracts/${id}`);
export const getClientContracts = (clientId: string) => api.get(`/isp/contracts/client/${clientId}`);
export const createContract = (data: object) => api.post('/isp/contracts', data);
export const updateContract = (id: string, data: object) => api.patch(`/isp/contracts/${id}`, data);
export const updateContractStatus = (id: string, status: string) => api.patch(`/isp/contracts/${id}/status`, { status });

// --- PPPoE (aba técnica do contrato) ---
export const getPppoeSession = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/pppoe/session`);
export const getPppoeHistory = (contractId: string, limit = 50) =>
  api.get(`/isp/contracts/${contractId}/pppoe/history`, { params: { limit } });
export const syncPppoeLogs = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/pppoe/sync-logs`);

// --- Stats ---
export const getIspStats = () => api.get('/isp/stats');

// --- POPs (re-export for convenience) ---
export const getPops = () => api.get('/isp/pops');
