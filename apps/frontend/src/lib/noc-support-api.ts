import api from './api';

export interface NocSupportSearchResult {
  providerSlug: string;
  providerName: string;
  clientId: number;
  clientName: string;
  cpfCnpj: string | null;
  contractId: number;
  contractStatus: string;
}

export interface GenerateNocSupportAccessResponse {
  exchangeToken: string;
  exchangeUrl: string;
}

export const searchNocSupportClients = (q: string) =>
  api.get<NocSupportSearchResult[]>('/super-admin/support/clients/search', {
    params: { q },
  });

export const generateNocSupportAccess = (body: {
  providerSlug: string;
  clientId: number;
  reason: string;
}) =>
  api.post<GenerateNocSupportAccessResponse>(
    '/super-admin/support/impersonation/generate',
    body,
  );
