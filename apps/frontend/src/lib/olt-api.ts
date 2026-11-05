import api from './api';

export const getOlts = () => api.get('/isp/olts');
export const getOlt = (id: number) => api.get(`/isp/olts/${id}`);
export const createOlt = (data: Record<string, unknown>) => api.post('/isp/olts', data);
export const updateOlt = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/olts/${id}`, data);
export const deleteOlt = (id: number) => api.delete(`/isp/olts/${id}`);
export const testOltConnection = (id: number) => api.post(`/isp/olts/${id}/test-connection`);
export const autofindOnus = (oltId: number) => api.post(`/isp/olts/${oltId}/autofind`);
export const getOltOnuTypes = (oltId: number) => api.get(`/isp/olts/${oltId}/onu-types`);
export const getOltPonOnus = (oltId: number, slot: number, port: number) =>
  api.get(`/isp/olts/${oltId}/pon-onus`, {
    params: { slot, port },
    timeout: 150000,
  });
export const getOltProvisionContext = (oltId: number, slot: number, port: number) =>
  api.get(`/isp/olts/${oltId}/provision-context`, {
    params: { slot, port },
    timeout: 150000,
  });

export const listParksPortProfiles = (oltId: string | number) =>
  api.get(`/isp/olts/${oltId}/parks-profiles`);

export const createParksPortProfile = (oltId: string | number, data: object) =>
  api.post(`/isp/olts/${oltId}/parks-profiles`, data);

export const updateParksPortProfile = (id: string | number, data: object) =>
  api.patch(`/isp/olts/parks-profiles/${id}`, data);

export const removeParksPortProfile = (id: string | number) =>
  api.delete(`/isp/olts/parks-profiles/${id}`);

export const getTemplates = (oltId?: number) =>
  api.get(`/isp/olt-templates${oltId ? `?olt_id=${oltId}` : ''}`);
export const getTemplate = (id: number) => api.get(`/isp/olt-templates/${id}`);
export const createTemplate = (data: Record<string, unknown>) => api.post('/isp/olt-templates', data);
export const updateTemplate = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/olt-templates/${id}`, data);
export const deleteTemplate = (id: number) => api.delete(`/isp/olt-templates/${id}`);
export const previewTemplate = (
  id: number,
  data: { onu_data: Record<string, unknown>; contract_id: string; configure_wan?: boolean },
) => api.post(`/isp/olt-templates/${id}/preview`, data);

export const getContractOnu = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/onu`);
export const saveContractOnu = (contractId: string, data: Record<string, unknown>) =>
  api.post(`/isp/contracts/${contractId}/onu`, data);
const OLT_SSH_TIMEOUT_MS = 300000;

export const provisionOnu = (
  contractId: string,
  data: { template_id: number; onu_data: Record<string, unknown>; configure_wan?: boolean },
) =>
  api.post(`/isp/contracts/${contractId}/onu/provision`, data, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });
export const removeOnu = (
  contractId: string,
  data?: { fiber_disconnected_confirmed?: boolean },
) =>
  api.post(`/isp/contracts/${contractId}/onu/remove`, data ?? {}, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });
export const resetOnu = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/onu/reset`, {}, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });
export const checkOnuStatus = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/onu/status`, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });

export const getAuthorizedOnus = (oltId?: number) =>
  api.get(`/isp/authorized-onus${oltId ? `?olt_id=${oltId}` : ''}`);

export const getAuthorizedOnuReport = (id: number) =>
  api.get(`/isp/authorized-onus/${id}/report`);

export const updateAuthorizedOnu = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/authorized-onus/${id}`, data);

export const removeAuthorizedOnu = (id: number) =>
  api.delete(`/isp/authorized-onus/${id}`);
