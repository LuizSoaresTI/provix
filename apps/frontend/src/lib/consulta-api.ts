import api from './api';

export type ConsultaContract = {
  id: number;
  plan_name: string;
  status: string;
  status_label: string;
  connection: 'offline' | 'online' | 'online_ipv6';
  connection_label: string;
  pop_name: string;
  nas_name: string;
  olt_name: string;
  slot_pon: string;
  portador: string;
  created_at: string;
};

export type ConsultaClientRow = {
  client_id: number;
  name: string;
  cpf_cnpj: string;
  contact: string;
  address: string;
  city: string;
  contracts: ConsultaContract[];
};

export type ConsultaResult = {
  total_clients: number;
  total_contracts: number;
  rows: ConsultaClientRow[];
};

export type ConsultaNasOption = {
  id: number;
  name: string;
  pop_ids: number[];
};

export type ConsultaOltPorta = {
  slot: number;
  pon: number;
};

export type ConsultaParams = Record<string, string>;

export const searchConsulta = (params: ConsultaParams) =>
  api.get<ConsultaResult>('/isp/consulta', { params });

export const listConsultaNas = () => api.get<ConsultaNasOption[]>('/isp/consulta/nas');

export const listConsultaOltPortas = (oltId: string) =>
  api.get<ConsultaOltPorta[]>('/isp/consulta/olt-portas', { params: { olt_id: oltId } });

export async function downloadConsultaPdf(params: ConsultaParams) {
  const response = await api.get('/isp/consulta/pdf', { params, responseType: 'blob' });
  const blob = response.data as Blob;
  const type = String(response.headers['content-type'] || '');
  if (!type.includes('pdf')) {
    throw new Error('Resposta invalida ao gerar PDF');
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'consulta-clientes.pdf';
  link.click();
  URL.revokeObjectURL(url);
}
