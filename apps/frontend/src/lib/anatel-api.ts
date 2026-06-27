import api from './api';

export type DiciPendenciasResponse = {
  counts: {
    clients_total: number;
    clients_missing_zone: number;
    clients_missing_ibge: number;
    clients_missing_person_type?: number;
    contracts_total: number;
    contracts_missing_medium: number;
    contracts_missing_technology: number;
  };
  clients: Array<{
    id: number;
    name: string;
    cpf_cnpj: string | null;
    address_city: string | null;
    address_state: string | null;
    address_zip: string | null;
    address_zone: string | null;
    address_ibge_code: string | null;
    person_type: string | null;
    missing_fields: string[];
  }>;
  contracts: Array<{
    id: number;
    client_id: number;
    status: string;
    pppoe_username: string | null;
    access_medium: string | null;
    access_technology: string | null;
    client_name: string;
    plan_name: string | null;
    missing_fields: string[];
  }>;
};

export type DiciGerarResponse = {
  reference_year: number;
  reference_month: number;
  included_contracts: number;
  excluded_contracts: number;
  grouped_rows: number;
  excluded: Array<{
    contract_id: number;
    client_id: number;
    client_name: string;
    contract_status: string;
    pppoe_username: string | null;
    plan_name: string | null;
    missing_fields: string[];
  }>;
  filename: string;
  csv_base64: string;
  csv_encoding: string;
  csv_delimiter: string;
  csv_line_ending: string;
};

export const getDiciPendencias = () =>
  api.get<DiciPendenciasResponse>('/anatel/dici/pendencias');

export const gerarArquivoDici = (year: number, month: number) =>
  api.post<DiciGerarResponse>('/anatel/dici/gerar', { year, month });

export function downloadDiciCsvFromResponse(result: DiciGerarResponse) {
  const binary = atob(result.csv_base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
