import api from './api';

export interface SaasPricingTier {
  id: number;
  label: string;
  min_clients: number;
  max_clients: number | null;
  price: number | null;
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

export interface BillingSuggestion {
  activeClients: number;
  tierLabel: string;
  price: number | null;
  negotiated: boolean;
}

export const getPricingTiers = () => api.get<SaasPricingTier[]>('/saas/pricing-tiers');

export const getPricingTier = (id: number) =>
  api.get<SaasPricingTier>(`/saas/pricing-tiers/${id}`);

export const updatePricingTier = (id: number, data: object) =>
  api.patch<SaasPricingTier>(`/saas/pricing-tiers/${id}`, data);

export const createPricingTier = (data: object) =>
  api.post<SaasPricingTier>('/saas/pricing-tiers', data);

export const getProviderBillingSuggestion = (providerId: string) =>
  api.get<BillingSuggestion>(`/saas/providers/${providerId}/billing-suggestion`);
