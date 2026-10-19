import api from './api';

export const DEFAULT_USERNAME_PATHS = [
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.2.Username',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.2.Username',
  'InternetGatewayDevice.WANDevice.2.WANConnectionDevice.1.WANPPPConnection.1.Username',
  'InternetGatewayDevice.WANDevice.2.WANConnectionDevice.1.WANPPPConnection.2.Username',
  'InternetGatewayDevice.WANDevice.2.WANConnectionDevice.2.WANPPPConnection.1.Username',
  'InternetGatewayDevice.WANDevice.2.WANConnectionDevice.2.WANPPPConnection.2.Username',
  'Device.PPP.Interface.1.Username',
  'Device.PPP.Interface.2.Username',
  'Device.PPP.Interface.3.Username',
  'Device.PPP.Interface.4.Username',
];

export type CpeManager = {
  id: number;
  vendor: 'genieacs';
  description: string;
  url: string;
  token_set: boolean;
  username_paths: string[];
  debug: boolean;
  show_wifi_password: boolean;
  portal_enabled: boolean;
  portal_wifi: boolean;
  portal_dns: boolean;
  portal_ping: boolean;
  portal_speedtest: boolean;
  filter_by_pop: boolean;
  is_active: boolean;
  pop_ids: number[];
};

export type CpeManagerInput = Omit<CpeManager, 'id' | 'token_set'> & { token?: string };

export type CpeTestResult = {
  ok: boolean;
  message: string;
  devices_in_sample?: number;
};

export const listCpeManagers = () => api.get<CpeManager[]>('/isp/cpe-managers');

export const createCpeManager = (data: CpeManagerInput) =>
  api.post<CpeManager>('/isp/cpe-managers', data);

export const updateCpeManager = (id: number, data: CpeManagerInput) =>
  api.patch<CpeManager>(`/isp/cpe-managers/${id}`, data);

export const removeCpeManager = (id: number) => api.delete(`/isp/cpe-managers/${id}`);

export const testCpeManager = (url: string, token?: string) =>
  api.post<CpeTestResult>('/isp/cpe-managers/test', { url, token: token || undefined });

export const testSavedCpeManager = (id: number, token?: string) =>
  api.post<CpeTestResult>(`/isp/cpe-managers/${id}/test`, { token: token || undefined });
