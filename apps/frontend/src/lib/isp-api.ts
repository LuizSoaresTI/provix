import api from './api';

// --- Clientes ---
export const getClients = (params?: object) => api.get('/isp/clients', { params });
export const getClient = (id: string) => api.get(`/isp/clients/${id}`);
export const createClient = (data: object) => api.post('/isp/clients', data);
export const updateClient = (id: string, data: object) => api.patch(`/isp/clients/${id}`, data);
export const removeClient = (id: string) => api.delete(`/isp/clients/${id}`);
export const checkClientCpf = (cpf: string) =>
  api.get(`/isp/clients/check-cpf?cpf=${encodeURIComponent(cpf)}`);
export const canDeleteClient = (clientId: number | string) =>
  api.get(`/isp/clients/${clientId}/can-delete`);
export const deleteClient = (clientId: number | string) =>
  api.delete(`/isp/clients/${clientId}`);
export const getClientStats = () => api.get('/isp/clients/stats');

// --- Planos de Serviço ---
export const getServicePlans = (params?: { includeInactive?: boolean }) =>
  api.get('/isp/service-plans', {
    params: params?.includeInactive ? { includeInactive: '1' } : undefined,
  });
export const getServicePlansByPop = (popId: string | number) =>
  api.get(`/isp/service-plans/by-pop/${popId}`);
export const getServicePlan = (id: string) => api.get(`/isp/service-plans/${id}`);
export const createServicePlan = (data: object) => api.post('/isp/service-plans', data);
export const updateServicePlan = (id: string, data: object) => api.patch(`/isp/service-plans/${id}`, data);
export const toggleServicePlan = (id: string) => api.patch(`/isp/service-plans/${id}/toggle`);
/** DELETE na API — efeito: soft delete (is_active = 0), bloqueado se houver contratos vinculados */
export const deleteServicePlan = (id: string | number) => api.delete(`/isp/service-plans/${id}`);

// --- Contratos ---
export const getContracts = (params?: object) => api.get('/isp/contracts', { params });
export const getContract = (id: string) => api.get(`/isp/contracts/${id}`);
export const getClientContracts = (clientId: string) => api.get(`/isp/contracts/client/${clientId}`);
export const createContract = (data: object) => api.post('/isp/contracts', data);
export const checkPppoeUsername = (username: string, excludeContractId?: string | number) =>
  api.get('/isp/contracts/check-pppoe', {
    params: {
      username,
      ...(excludeContractId != null && excludeContractId !== ''
        ? { excludeContractId }
        : {}),
    },
  });
export const updateContract = (id: string, data: object) => api.patch(`/isp/contracts/${id}`, data);
export const updateContractStatus = (id: string, status: string) => api.patch(`/isp/contracts/${id}/status`, { status });
export const getContractOpenInvoices = (id: string | number) =>
  api.get(`/isp/contracts/${id}/open-invoices`);
export const deleteContract = (id: string | number, reason: string) =>
  api.delete(`/isp/contracts/${id}`, { data: { reason } });
export const syncContractMikrotik = (id: string | number) => api.post(`/isp/contracts/${id}/sync-mikrotik`);
export const reactivateContract = (contractId: string | number) => api.post(`/isp/contracts/${contractId}/reactivate`);
export const updatePppoeCredentials = (
  contractId: string | number,
  data: { pppoe_username?: string; pppoe_password?: string },
) => api.patch(`/isp/contracts/${contractId}/pppoe-credentials`, data);

export const setContractFixedIp = (contractId: string | number, ipAddress: string | null) =>
  api.patch(`/isp/contracts/${contractId}/fixed-ip`, { ip_address: ipAddress });

// --- PPPoE (aba técnica do contrato) ---
export const getPppoeSession = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/pppoe/session`);
export const getPppoeHistory = (contractId: string, limit = 50) =>
  api.get(`/isp/contracts/${contractId}/pppoe/history`, { params: { limit } });
export const syncPppoeLogs = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/pppoe/sync-logs`);
export const getRadiusLogs = (contractId: string, limit = 100) =>
  api.get(`/isp/contracts/${contractId}/pppoe/radius-logs`, { params: { limit } });
export const unbindRadiusMac = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/pppoe/unbind-mac`);
export const restartPppoeSession = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/pppoe/restart-session`);
export const resetRadiusCredential = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/pppoe/reset-radius`);

export const getClientTrafficStatement = (
  clientId: string | number,
  params: {
    contract_id?: string | number;
    date_from?: string;
    date_to?: string;
    starttime_only?: boolean;
    show_offline?: boolean;
  },
) =>
  api.get(`/isp/clients/${clientId}/traffic/statement`, {
    params: {
      ...params,
      starttime_only: params.starttime_only ? '1' : '0',
      show_offline: params.show_offline ? '1' : '0',
    },
  });

// --- Acesso remoto ao equipamento ---
export const getRemoteAccessData = (contractId: string | number) =>
  api.get(`/isp/contracts/${contractId}/remote-access`);

export const createNatAccess = (
  contractId: string | number,
  data: { client_ip: string; duration_minutes: number },
) => api.post(`/isp/contracts/${contractId}/remote-access/nat`, data);

export const removeNatAccess = (contractId: string | number, comment: string) =>
  api.delete(`/isp/contracts/${contractId}/remote-access/nat`, { data: { comment } });

// --- Stats ---
export const getIspStats = () => api.get('/isp/stats');
export const getDashboardMetrics = () => api.get('/isp/dashboard/metrics');
export const getDashboardActivity = (limit = 5) => api.get('/isp/dashboard/activity', { params: { limit } });
export const getDashboardRecentClients = (limit = 5) => api.get('/isp/dashboard/recent-clients', { params: { limit } });
export const getDashboardNasConnections = () => api.get('/isp/dashboard/nas-connections');
export const getDashboardClientesSemFatura = () => api.get('/isp/dashboard/clientes-sem-fatura');

// --- Logs de Acesso ---
export const getAccessLogs = (limit = 100) =>
  api.get('/isp/access-logs', { params: { limit } });
export const getAccessLogsRecent = (limit = 10) =>
  api.get('/isp/access-logs/recent', { params: { limit } });
export const getOnlineUsers = () => api.get('/isp/access-logs/online');

// --- POPs (re-export for convenience) ---
export const getPops = () => api.get('/isp/pops');

export type GeocodeSearchResult = {
  lat: number;
  lng: number;
  displayName: string;
};

export const searchGeocode = (q: string) =>
  api.get<GeocodeSearchResult | null>('/geocoding/search', { params: { q } });
