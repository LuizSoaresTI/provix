import api from './api';

export const fetchReport = (endpoint: string, params: Record<string, string | number | undefined>) => {
  const clean: Record<string, string> = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') clean[k] = String(v);
  });
  return api.get(endpoint, { params: clean });
};

export const getSavedReports = (type?: string) =>
  api.get('/isp/reports/saved', { params: type ? { type } : {} });
