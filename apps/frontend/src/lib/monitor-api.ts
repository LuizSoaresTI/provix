import api from './api';

export const getMonitorSummary = () => api.get('/isp/monitoramento');

export const getMonitorOnus = (params?: { olt_id?: number; state?: string }) =>
  api.get('/isp/monitoramento/onus', { params });

export const getMonitorHistory = (id: number) =>
  api.get(`/isp/monitoramento/onus/${id}/historico`);

export const pollMonitor = () => api.post('/isp/monitoramento/ler', {}, { timeout: 300000 });

export const pollMonitorOlt = (id: number) =>
  api.post(`/isp/monitoramento/olts/${id}/ler`, {}, { timeout: 180000 });
