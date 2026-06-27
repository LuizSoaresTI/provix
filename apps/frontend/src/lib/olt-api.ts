import api from './api';

export const getOlts = () => api.get('/isp/olts');
export const getOlt = (id: number) => api.get(`/isp/olts/${id}`);
export const createOlt = (data: Record<string, unknown>) => api.post('/isp/olts', data);
export const updateOlt = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/olts/${id}`, data);
export const testOltConnection = (id: number) => api.post(`/isp/olts/${id}/test-connection`);
export const autofindOnus = (oltId: number) => api.post(`/isp/olts/${oltId}/autofind`);

export const getTemplates = (oltId?: number) =>
  api.get(`/isp/olt-templates${oltId ? `?olt_id=${oltId}` : ''}`);
export const getTemplate = (id: number) => api.get(`/isp/olt-templates/${id}`);
export const createTemplate = (data: Record<string, unknown>) => api.post('/isp/olt-templates', data);
export const updateTemplate = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/olt-templates/${id}`, data);
export const deleteTemplate = (id: number) => api.delete(`/isp/olt-templates/${id}`);
export const previewTemplate = (
  id: number,
  data: { onu_data: Record<string, unknown>; contract_id: string },
) => api.post(`/isp/olt-templates/${id}/preview`, data);

export const getContractOnu = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/onu`);
export const saveContractOnu = (contractId: string, data: Record<string, unknown>) =>
  api.post(`/isp/contracts/${contractId}/onu`, data);
const OLT_SSH_TIMEOUT_MS = 300000;

export const provisionOnu = (
  contractId: string,
  data: { template_id: number; onu_data: Record<string, unknown> },
) =>
  api.post(`/isp/contracts/${contractId}/onu/provision`, data, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });
export const removeOnu = (contractId: string) =>
  api.post(`/isp/contracts/${contractId}/onu/remove`, undefined, {
    timeout: OLT_SSH_TIMEOUT_MS,
  });
export const checkOnuStatus = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/onu/status`);

export const getAuthorizedOnus = (oltId?: number) =>
  api.get(`/isp/authorized-onus${oltId ? `?olt_id=${oltId}` : ''}`);

export const getAuthorizedOnuReport = (id: number) =>
  api.get(`/isp/authorized-onus/${id}/report`);

export const updateAuthorizedOnu = (id: number, data: Record<string, unknown>) =>
  api.patch(`/isp/authorized-onus/${id}`, data);

export const removeAuthorizedOnu = (id: number) =>
  api.delete(`/isp/authorized-onus/${id}`);
