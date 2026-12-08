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

export type ConsultaQuery = {
  name?: string;
  cpf_cnpj?: string;
  person_type?: string;
  contact?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  complement?: string;
  connection?: string;
  status?: string;
  service_type?: string;
  plan_id?: string;
  pop_id?: string;
  nas_id?: string;
  olt_id?: string;
  olt_slot?: string;
  olt_pon?: string;
  payment_account_id?: string;
  contract_type?: string;
  unified?: string;
  created_from?: string;
  created_to?: string;
};
