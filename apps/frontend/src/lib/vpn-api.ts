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

const nasVpnBase = (providerSlug: string, nasId: string | number) =>
  `/vpn/providers/${providerSlug}/nas/${nasId}`;

export const createVpnPeer = (
  providerSlug: string,
  nasId: string | number,
  routerosVersion: '6' | '7' = '7',
) =>
  api.post<CreateVpnPeerResponse>(`${nasVpnBase(providerSlug, nasId)}/peers`, {
    routerosVersion,
  });

export const reissueVpnToken = (providerSlug: string, nasId: string | number) =>
  api.post<CreateVpnPeerResponse>(`${nasVpnBase(providerSlug, nasId)}/peers/reissue-token`);

export const getVpnStatus = (providerSlug: string, nasId: string | number) =>
  api.get<VpnPeerStatus>(`${nasVpnBase(providerSlug, nasId)}/status`);

export const getVpnScript = (providerSlug: string, nasId: string | number) =>
  api.get<string>(`${nasVpnBase(providerSlug, nasId)}/script`, { responseType: 'text' });
