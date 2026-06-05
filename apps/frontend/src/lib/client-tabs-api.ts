import api from './api';

export function getUploadUrl(fileurl: string): string {
  const base = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/api\/?$/, '');
  return `${base}${fileurl}`;
}

export const getDocuments = (clientId: string) =>
  api.get(`/isp/clients/${clientId}/documents`);

export const uploadDocument = (clientId: string, formData: FormData) =>
  api.post(`/isp/clients/${clientId}/documents`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export const deleteDocument = (clientId: string, id: number) =>
  api.delete(`/isp/clients/${clientId}/documents/${id}`);

export const getNotes = (clientId: string) =>
  api.get(`/isp/clients/${clientId}/notes`);

export const createNote = (clientId: string, data: { contract_id: string; note: string }) =>
  api.post(`/isp/clients/${clientId}/notes`, data);

export const deleteNote = (clientId: string, id: number) =>
  api.delete(`/isp/clients/${clientId}/notes/${id}`);

export const getActivityLogs = (clientId: string, limit = 100, offset = 0) =>
  api.get(`/isp/clients/${clientId}/logs?limit=${limit}&offset=${offset}`);
