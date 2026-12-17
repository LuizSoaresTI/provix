export type OltCard = {
  id: number;
  name: string;
  vendor: string;
  model?: string;
  ip_address: string;
  snmp_configured: number;
  reachable: number | null;
  onu_total: number | null;
  onu_online: number | null;
  last_error: string | null;
  last_polled_at: string | null;
};

export type AlarmRow = {
  olt_id: number;
  slot: number | null;
  port: number | null;
  onu_id: number | null;
  serial_number: string | null;
  id: number;
  olt_name: string;
  alarm_type: string;
  message: string;
  raised_at: string | null;
};

export type BoardRow = {
  olt_id: number;
  frame_id: number;
  slot: number;
  board_name: string;
  work_mode: string;
  oper_status: string;
};

export type PonRow = {
  olt_id: number;
  slot: number;
  port: number;
  link_status: string;
  oper_status: string;
  tx_dbm: number | string | null;
};

export type OnuRow = {
  olt_id: number;
  id: number;
  olt_name: string;
  vendor: string;
  slot: number;
  port: number;
  onu_id: number;
  serial_number: string;
  name: string;
  run_state: string;
  rx_dbm: number | string | null;
  client_name: string | null;
  last_polled_at: string | null;
};

export type History = {
  onu: OnuRow;
  samples: Array<{ rx_dbm: number | string; sampled_at: string }>;
  hourly: Array<{ hour_start: string; rx_min: number | string; rx_avg: number | string; rx_max: number | string; samples: number }>;
};
