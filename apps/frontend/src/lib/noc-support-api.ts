import api from './api';

export interface NocSupportProviderSearchResult {
  providerSlug: string;
  providerName: string;
}

export interface NocSupportSearchResult {
  providerSlug: string;
  providerName: string;
  clientId: number;
  clientName: string;
  cpfCnpj: string | null;
  contractId: number;
  contractStatus: string;
}

export interface NocSupportSearchResponse {
  providers: NocSupportProviderSearchResult[];
  clients: NocSupportSearchResult[];
}

export interface GenerateNocSupportAccessResponse {
  exchangeToken: string;
  exchangeUrl: string;
}

export const searchNocSupport = (q: string) =>
  api.get<NocSupportSearchResponse>('/super-admin/support/clients/search', {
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
