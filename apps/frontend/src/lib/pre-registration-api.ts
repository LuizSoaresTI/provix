import axios from 'axios';
import api, { resolveApiBaseUrl } from './api';

export type PreRegistrationStatus = 'pending' | 'approved' | 'rejected';

export type PreRegistrationListItem = {
  id: number;
  name: string;
  cpf_cnpj: string;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  status: PreRegistrationStatus;
  client_id?: number | null;
  created_at?: string | null;
};

export type PreRegistrationDetail = PreRegistrationListItem & {
  person_type?: string | null;
  rg?: string | null;
  inscricao_estadual?: string | null;
  birth_date?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_ibge_code?: string | null;
  address_zone?: string | null;
  address_zip?: string | null;
  address_lat?: string | number | null;
  address_lng?: string | number | null;
  notes?: string | null;
  service_plan_id?: number | null;
  service_plan_name?: string | null;
  service_plan_price?: string | number | null;
  due_day?: number | null;
  payment_method?: 'boleto' | 'carne' | null;
  portal_password?: string | null;
  contract_id?: number | null;
  rejection_reason?: string | null;
  reviewed_by?: number | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  updated_at?: string | null;
};

export type PreRegistrationPayload = {
  name: string;
  cpfCnpj: string;
  personType?: string;
  rg?: string;
  inscricaoEstadual?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  birthDate?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  addressCity?: string;
  addressState?: string;
  addressIbgeCode?: string;
  addressZone?: string;
  addressZip?: string;
  addressLat?: number;
  addressLng?: number;
  notes?: string;
  servicePlanId: number;
  dueDay: number;
};

export type PreRegistrationPlan = {
  id: number;
  name: string;
  download_mbps?: number;
  upload_mbps?: number;
  price: string | number;
};

export type PreRegistrationOptions = {
  served: boolean;
  city: string;
  message: string | null;
  plans: PreRegistrationPlan[];
  dueDays: number[];
};

export type PreRegistrationSubmitResult = {
  id: number;
  status: PreRegistrationStatus;
  username: string;
  portalPassword: string;
  centralPath: string;
};

export type ApprovePreRegistrationPayload = {
  popId: number;
  nasId: number;
  pppoeUsername: string;
  pppoePassword: string;
  macAddress?: string;
  paymentAccountId?: number;
  paymentMethod: 'boleto' | 'carne';
  installAddressSameAsClient?: boolean;
  installAddressStreet?: string;
  installAddressNumber?: string;
  installAddressComplement?: string;
  installAddressNeighborhood?: string;
  installAddressCity?: string;
  installAddressState?: string;
  installAddressIbgeCode?: string;
  installAddressZone?: string;
  installAddressZip?: string;
  installAddressLat?: number;
  installAddressLng?: number;
};

export const PRE_REGISTRATION_STATUS_LABEL: Record<PreRegistrationStatus, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Recusado',
};

export function preRegistrationError(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

export async function getPreRegistrationProvider(slug: string) {
  const { data } = await axios.get(`${resolveApiBaseUrl()}/portal/${slug}/info`);
  return data as {
    slug: string;
    trade_name?: string;
    company_name?: string;
    logo_url?: string | null;
    logo_collapsed_url?: string | null;
  };
}

export async function getPreRegistrationOptions(slug: string, city: string) {
  const { data } = await axios.get(`${resolveApiBaseUrl()}/pre-cadastro/${slug}/opcoes`, { params: { city } });
  return data as PreRegistrationOptions;
}

export async function locatePreRegistrationAddress(slug: string, query: string) {
  const { data } = await axios.get(`${resolveApiBaseUrl()}/pre-cadastro/${slug}/mapa`, {
    params: { q: query },
  });
  if (!data || typeof data.lat !== 'number' || typeof data.lng !== 'number') return null;
  return data as { lat: number; lng: number; displayName?: string };
}

export async function submitPreRegistration(slug: string, payload: PreRegistrationPayload) {
  const { data } = await axios.post(`${resolveApiBaseUrl()}/pre-cadastro/${slug}`, payload);
  return data as PreRegistrationSubmitResult;
}

export function preRegistrationLogoUrl(path?: string | null) {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  const base = resolveApiBaseUrl().replace(/\/api$/, '');
  return `${base}${path}`;
}

export const getPreRegistrations = (params?: object, signal?: AbortSignal) =>
  api.get('/isp/pre-registrations', { params, signal });

export const getPreRegistration = (id: string | number) =>
  api.get(`/isp/pre-registrations/${id}`);

export const getPreRegistrationOptionsAuth = (city: string) =>
  api.get('/isp/pre-registrations/opcoes', { params: { city } });

export const approvePreRegistration = (id: string | number, payload: ApprovePreRegistrationPayload) =>
  api.post(`/isp/pre-registrations/${id}/approve`, payload);

export const rejectPreRegistration = (id: string | number, reason: string) =>
  api.post(`/isp/pre-registrations/${id}/reject`, { reason });

export const updatePreRegistration = (id: string | number, payload: PreRegistrationPayload) =>
  api.patch(`/isp/pre-registrations/${id}`, payload);
