export type ReportColumn = {
  key: string;
  label: string;
  format?: 'date' | 'datetime' | 'money' | 'signal';
};

export type ReportDef = {
  title: string;
  endpoint: string;
  type: string;
  dateRange?: boolean;
  nasFilter?: boolean;
  oltFilter?: boolean;
  formalHeader?: boolean;
  columns: ReportColumn[];
};

const reports: Record<string, ReportDef> = {
  'financeiro/boletos-recebidos': {
    title: 'Boletos Recebidos',
    endpoint: '/isp/reports/financeiro/boletos-recebidos',
    type: 'financeiro_boletos_recebidos',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'paid_at', label: 'Pago em', format: 'datetime' },
      { key: 'payment_method', label: 'Forma' },
      { key: 'gateway', label: 'Gateway' },
    ],
  },
  'financeiro/boletos-cancelados': {
    title: 'Boletos Cancelados',
    endpoint: '/isp/reports/financeiro/boletos-cancelados',
    type: 'financeiro_boletos_cancelados',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'due_date', label: 'Vencimento', format: 'date' },
      { key: 'cancelled_at', label: 'Cancelado em', format: 'datetime' },
    ],
  },
  'financeiro/boletos-baixados': {
    title: 'Boletos Baixados',
    endpoint: '/isp/reports/financeiro/boletos-baixados',
    type: 'financeiro_boletos_baixados',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'paid_at', label: 'Baixa em', format: 'datetime' },
      { key: 'paid_by', label: 'Baixado por' },
    ],
  },
  'contratos/ativacoes': {
    title: 'Ativacoes de Contratos',
    endpoint: '/isp/reports/contratos/ativacoes',
    type: 'contratos_ativacoes',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'price', label: 'Valor', format: 'money' },
      { key: 'start_date', label: 'Inicio', format: 'date' },
      { key: 'pppoe_username', label: 'Login PPPoE' },
      { key: 'nas_name', label: 'NAS' },
    ],
  },
  'contratos/cancelamentos': {
    title: 'Cancelamentos de Contratos',
    endpoint: '/isp/reports/contratos/cancelamentos',
    type: 'contratos_cancelamentos',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'cancelled_at', label: 'Cancelado em', format: 'datetime' },
      { key: 'pppoe_username', label: 'Login PPPoE' },
    ],
  },
  'atendimento/ocorrencias': {
    title: 'Ocorrencias',
    endpoint: '/isp/reports/atendimento/ocorrencias',
    type: 'atendimento_ocorrencias',
    dateRange: true,
    columns: [
      { key: 'number', label: 'Numero' },
      { key: 'title', label: 'Titulo' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'status', label: 'Status' },
      { key: 'opened_at', label: 'Aberto em', format: 'datetime' },
      { key: 'closed_at', label: 'Fechado em', format: 'datetime' },
    ],
  },
  'atendimento/ordens-servico': {
    title: 'Ordens de Servico',
    endpoint: '/isp/reports/atendimento/os',
    type: 'atendimento_os',
    dateRange: true,
    columns: [
      { key: 'number', label: 'Numero' },
      { key: 'reason', label: 'Motivo' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'technician_name', label: 'Tecnico' },
      { key: 'status', label: 'Status' },
      { key: 'scheduled_at', label: 'Agendado', format: 'datetime' },
    ],
  },
  'tecnico/logs-autenticacao': {
    title: 'Logs de Autenticacao PPPoE',
    endpoint: '/isp/reports/tecnico/logs-autenticacao',
    type: 'tecnico_logs_autenticacao',
    dateRange: true,
    nasFilter: true,
    formalHeader: true,
    columns: [
      { key: 'username', label: 'Usuario PPPoE' },
      { key: 'event_at', label: 'Data/Hora', format: 'datetime' },
      { key: 'event_type', label: 'Evento' },
      { key: 'ip_address', label: 'IP Atribuido' },
      { key: 'caller_id', label: 'MAC' },
      { key: 'nas_name', label: 'NAS' },
      { key: 'failure_reason', label: 'Motivo Falha' },
    ],
  },
  'tecnico/clientes-conectados': {
    title: 'Clientes Conectados por NAS',
    endpoint: '/isp/reports/tecnico/clientes-conectados',
    type: 'tecnico_clientes_conectados',
    nasFilter: true,
    columns: [
      { key: 'nas_name', label: 'NAS' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'pppoe_username', label: 'Login' },
      { key: 'ip_address', label: 'IP' },
      { key: 'connected_at', label: 'Conectado em', format: 'datetime' },
    ],
  },
  'tecnico/ip-fixo': {
    title: 'Clientes com IP Fixo',
    endpoint: '/isp/reports/tecnico/ip-fixo',
    type: 'tecnico_ip_fixo',
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'pppoe_username', label: 'Login' },
      { key: 'ip_address', label: 'IP Fixo' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'nas_name', label: 'NAS' },
    ],
  },
  'ftth/onu': {
    title: 'ONU',
    endpoint: '/isp/reports/ftth/onu',
    type: 'ftth_onu',
    oltFilter: true,
    columns: [
      { key: 'olt_name', label: 'OLT' },
      { key: 'sn_onu', label: 'Serial' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'slot', label: 'Slot' },
      { key: 'port', label: 'Porta' },
      { key: 'ont_id', label: 'ONT ID' },
      { key: 'vlan', label: 'VLAN' },
      { key: 'status', label: 'Status' },
    ],
  },
  'ftth/onu-sinal': {
    title: 'ONU Sinal',
    endpoint: '/isp/reports/ftth/onu-sinal',
    type: 'ftth_onu_sinal',
    oltFilter: true,
    columns: [
      { key: 'olt_name', label: 'OLT' },
      { key: 'sn_onu', label: 'Serial' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'last_signal', label: 'Sinal (dBm)', format: 'signal' },
      { key: 'signal_quality', label: 'Qualidade' },
      { key: 'last_check', label: 'Ultima leitura', format: 'datetime' },
    ],
  },
};

export function getReportDef(category: string, report: string): ReportDef | null {
  return reports[`${category}/${report}`] || null;
}

export const REPORT_MENU = [
  {
    label: 'Financeiro',
    items: [
      { href: '/relatorios/financeiro/boletos-recebidos', label: 'Boletos Recebidos' },
      { href: '/relatorios/financeiro/boletos-cancelados', label: 'Boletos Cancelados' },
      { href: '/relatorios/financeiro/boletos-baixados', label: 'Boletos Baixados' },
    ],
  },
  {
    label: 'Contratos',
    items: [
      { href: '/relatorios/contratos/ativacoes', label: 'Ativacoes' },
      { href: '/relatorios/contratos/cancelamentos', label: 'Cancelamentos' },
    ],
  },
  {
    label: 'Atendimento',
    items: [
      { href: '/relatorios/atendimento/ocorrencias', label: 'Ocorrencias' },
      { href: '/relatorios/atendimento/ordens-servico', label: 'Ordens de Servico' },
    ],
  },
  {
    label: 'Tecnico',
    items: [
      { href: '/relatorios/tecnico/logs-autenticacao', label: 'Logs PPPoE' },
      { href: '/relatorios/tecnico/clientes-conectados', label: 'Conectados por NAS' },
      { href: '/relatorios/tecnico/ip-fixo', label: 'IP Fixo' },
    ],
  },
  {
    label: 'FTTH',
    items: [
      { href: '/relatorios/ftth/onu', label: 'ONU' },
      { href: '/relatorios/ftth/onu-sinal', label: 'ONU Sinal' },
    ],
  },
];
