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

export interface GenerateNocProviderAccessResponse {
  access_token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    provider: { id: string; name: string; slug: string };
  };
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

export const generateNocProviderAccess = (body: {
  providerSlug: string;
  reason: string;
}) =>
  api.post<GenerateNocProviderAccessResponse>(
    '/super-admin/support/provider-access/generate',
    body,
  );
