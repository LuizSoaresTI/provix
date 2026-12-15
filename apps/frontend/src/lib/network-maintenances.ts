import api from './api';

export const SEVERITY_OPTIONS = [
  { value: 0, label: 'Desconhecido' },
  { value: 1, label: 'Operacional' },
  { value: 2, label: 'Problemas de performance' },
  { value: 3, label: 'Indisponibilidade parcial' },
  { value: 4, label: 'Indisponibilidade total' },
];

export const STATUS_OPTIONS = [
  { value: 0, label: 'Desconhecido' },
  { value: 1, label: 'Investigando' },
  { value: 2, label: 'Identificado' },
  { value: 3, label: 'Observando' },
  { value: 4, label: 'Resolvido' },
];

export function severityLabel(value: number) {
  return SEVERITY_OPTIONS.find((item) => item.value === Number(value))?.label || 'Desconhecido';
}

export function statusLabel(value: number) {
  return STATUS_OPTIONS.find((item) => item.value === Number(value))?.label || 'Desconhecido';
}

export type MaintenancePayload = {
  description: string;
  startsAt: string;
  endsAt: string;
  notes?: string;
  centralText?: string;
  uraText?: string;
  sendSms: boolean;
  isActive: boolean;
  severity: number;
  status: number;
  popIds: number[];
  nasIds: number[];
  oltIds: number[];
  cities: string[];
  neighborhoods: string[];
  streets: string[];
};

export type AddressPlace = {
  city: string;
  neighborhood: string;
  street: string;
};

export const getNetworkMaintenances = () => api.get('/isp/network-maintenances');
export const getMaintenanceAddresses = () => api.get<AddressPlace[]>('/isp/network-maintenances/enderecos');
export const getNetworkMaintenance = (id: number | string) => api.get(`/isp/network-maintenances/${id}`);
export const createNetworkMaintenance = (data: MaintenancePayload) => api.post('/isp/network-maintenances', data);
export const updateNetworkMaintenance = (id: number | string, data: MaintenancePayload) =>
  api.patch(`/isp/network-maintenances/${id}`, data);
export const deleteNetworkMaintenance = (id: number | string) => api.delete(`/isp/network-maintenances/${id}`);
export const resolveNetworkMaintenance = (id: number | string) =>
  api.post(`/isp/network-maintenances/${id}/resolver`);
