import api from './api';

export interface VpnPeerStatus {
  status: 'connected' | 'disconnected' | 'none';
  last_handshake_at: string | null;
  peer_status: 'pending' | 'active' | 'revoked' | null;
  tunnel_ip: string | null;
  token_available: boolean;
  token_expires_at: string | null;
  routeros_version: '6' | '7' | null;
}

export interface CreateVpnPeerResponse {
  id: number;
  downloadUrl: string;
  routerosVersion: '6' | '7';
}

export const createVpnPeer = (providerSlug: string, routerosVersion: '6' | '7' = '7') =>
  api.post<CreateVpnPeerResponse>(`/vpn/providers/${providerSlug}/peers`, {
    routerosVersion,
  });

export const reissueVpnToken = (providerSlug: string) =>
  api.post<CreateVpnPeerResponse>(`/vpn/providers/${providerSlug}/peers/reissue-token`);

export const getVpnStatus = (providerSlug: string) =>
  api.get<VpnPeerStatus>(`/vpn/providers/${providerSlug}/status`);

export const getVpnScript = (providerSlug: string) =>
  api.get<string>(`/vpn/providers/${providerSlug}/script`, { responseType: 'text' });
