import axios from 'axios';
import api from './api';
import { clearPortalSession, getPortalToken } from './portal-utils';

export function createPortalApi(slug: string) {
  const api = axios.create({
    baseURL: process.env.NEXT_PUBLIC_API_URL,
    headers: { 'Content-Type': 'application/json' },
  });

  api.interceptors.request.use((config) => {
    const token = getPortalToken(slug);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  api.interceptors.response.use(
    (res) => res,
    (error) => {
      if (error.response?.status === 401 && typeof window !== 'undefined') {
        clearPortalSession(slug);
        window.location.href = `/${slug}/central/login`;
      }
      return Promise.reject(error);
    },
  );

  return api;
}

export async function getPortalInvoicePayment(slug: string, invoiceId: number | string) {
  const portalApi = createPortalApi(slug);
  const { data } = await portalApi.get(`/portal/${slug}/invoices/${invoiceId}/payment`);
  return data;
}

export async function getPortalProviderInfo(slug: string) {
  const { data } = await axios.get(
    `${process.env.NEXT_PUBLIC_API_URL}/portal/${slug}/info`,
  );
  return data;
}

export async function portalLogin(slug: string, cpf_cnpj: string, password: string) {
  const { data } = await axios.post(
    `${process.env.NEXT_PUBLIC_API_URL}/portal/${slug}/auth/login`,
    { cpf_cnpj, password },
  );
  return data;
}

export async function exchangePortalSupportToken(slug: string, token: string) {
  const { data } = await axios.post(
    `${process.env.NEXT_PUBLIC_API_URL}/portal/${slug}/auth/exchange-support-token`,
    { token },
  );
  return data as {
    access_token: string;
    client_name: string;
    contract_status: string;
    impersonated: boolean;
  };
}

export function setContractPortalPassword(contractId: number | string, password: string) {
  return api.post(`/isp/contracts/${contractId}/portal-password`, { password });
}

export async function getPortalContracts(slug: string) {
  const portalApi = createPortalApi(slug);
  return portalApi.get(`/portal/${slug}/contracts`);
}
