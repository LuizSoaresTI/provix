import api from './api';

export const getPops = () => api.get('/isp/pops');
export const getPop = (id: string) => api.get(`/isp/pops/${id}`);
export const createPop = (data: object) => api.post('/isp/pops', data);
export const updatePop = (id: string, data: object) => api.patch(`/isp/pops/${id}`, data);
export const togglePop = (id: string) => api.patch(`/isp/pops/${id}/toggle`);

export const getNasList = () => api.get('/isp/nas');
export const getNas = (id: string) => api.get(`/isp/nas/${id}`);
export const createNas = (data: object) => api.post('/isp/nas', data);

export type UpdateNasPayload = {
  name?: string;
  host?: string;
  port?: number;
  popId?: number | null;
  fixedIpRangeStart?: string | null;
  fixedIpRangeEnd?: string | null;
  [key: string]: unknown;
};

export const updateNas = (id: string, data: UpdateNasPayload) => api.patch(`/isp/nas/${id}`, data);
export const deleteNas = (id: string) => api.delete(`/isp/nas/${id}`);
export const toggleNas = (id: string) => api.patch(`/isp/nas/${id}/toggle`);
export const testNasConnection = (id: string) => api.post(`/isp/nas/${id}/test`);
export const getNasStatus = (id: string) => api.get(`/isp/nas/${id}/status`);
export const syncNasPlans = (id: string) => api.post(`/isp/nas/${id}/sync-plans`);
export const syncNasProfiles = (id: string) => api.post(`/isp/nas/${id}/sync-profiles`);
export const getNasSessions = (id: string) => api.get(`/isp/nas/${id}/sessions`);
