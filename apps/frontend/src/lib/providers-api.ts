import api from './api';
import { Provider, SaasPlan } from '@/types';

export interface ProviderAdminAccess {
  login: string;
  email: string;
  password: string;
}

export interface CreateProviderResponse {
  provider: Provider;
  adminAccess: ProviderAdminAccess;
  migrationsApplied?: string[];
  migrationsMessage?: string;
}

export interface ProvidersResponse {
  data: Provider[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ProvidersFilters {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export const getProviders = (filters?: ProvidersFilters) =>
  api.get<ProvidersResponse>('/providers', { params: filters });

export const getProvider = (id: string) =>
  api.get<Provider>(`/providers/${id}`);

export const createProvider = (data: any) =>
  api.post<CreateProviderResponse>('/providers', data);

export const updateProvider = (id: string, data: any) =>
  api.patch<Provider>(`/providers/${id}`, data);

export const updateProviderStatus = (id: string, status: string) =>
  api.patch(`/providers/${id}/status`, { status });

export const uploadProviderLogo = (id: string, file: File) => {
  const form = new FormData();
  form.append('logo', file);
  return api.post(`/providers/${id}/logo`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getPlans = () =>
  api.get<SaasPlan[]>('/providers/plans');

export const getPlan = (id: string) =>
  api.get<SaasPlan>(`/providers/plans/${id}`);

export const createPlan = (data: any) =>
  api.post<SaasPlan>('/providers/plans', data);

export const updatePlan = (id: string, data: any) =>
  api.patch<SaasPlan>(`/providers/plans/${id}`, data);

export const togglePlanStatus = (id: string) =>
  api.patch(`/providers/plans/${id}/toggle`);
