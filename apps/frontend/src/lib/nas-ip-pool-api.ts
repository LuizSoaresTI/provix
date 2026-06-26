import api from './api';

export type NasIpPoolSummary = {
  fixed_ip_range_start: string | null;
  fixed_ip_range_end: string | null;
  total_in_range: number;
  in_use: number;
  available: number;
};

export type NasIpPoolAvailable = {
  ips: string[];
  total: number;
};

export const getNasIpPool = (id: string) =>
  api.get<NasIpPoolSummary>(`/isp/nas/${id}/ip-pool`);

export const getNasIpPoolAvailable = (id: string) =>
  api.get<NasIpPoolAvailable>(`/isp/nas/${id}/ip-pool/available`);
