export type ReportColumn = {
  key: string;
  label: string;
  format?: 'date' | 'datetime' | 'money' | 'signal';
  showWhenStatus?: string;
};

export type ReportStatusOption = {
  value: string;
  label: string;
};

export type ReportDef = {
  title: string;
  endpoint: string;
  type: string;
  dateRange?: boolean;
  dateParams?: { start: string; end: string };
  /** Busca por IP/data/hora (estilo SGP) — nao lista todos os clientes */
  authSearchForm?: boolean;
  statusOptions?: ReportStatusOption[];
  defaultStatus?: string;
  /** Label do filtro statusOptions (padrao: Status) */
  statusLabel?: string;
  /** Query param do filtro statusOptions (padrao: status) */
  statusParam?: string;
  nasFilter?: boolean;
  oltFilter?: boolean;
  popFilter?: boolean;
  /** Gera o relatorio ao abrir a pagina */
  autoLoad?: boolean;
  /** Reconsulta o relatorio enquanto a pagina estiver aberta */
  refreshIntervalMs?: number;
  formalHeader?: boolean;
  columns: ReportColumn[];
};

const reports: Record<string, ReportDef> = {
  'financeiro/boletos-recebidos': {
    title: 'Titulos Recebidos',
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
      { key: 'gateway', label: 'Portador' },
    ],
  },
  'financeiro/boletos-cancelados': {
    title: 'Titulos Cancelados',
    endpoint: '/isp/reports/financeiro/boletos-cancelados',
    type: 'financeiro_boletos_cancelados',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'due_date', label: 'Vencimento', format: 'date' },
      { key: 'cancelled_at', label: 'Cancelado em', format: 'datetime' },
      { key: 'cancelled_by', label: 'Cancelado por' },
      { key: 'cancellation_reason', label: 'Motivo' },
      { key: 'gateway', label: 'Portador' },
    ],
  },
  'financeiro/boletos-baixados': {
    title: 'Titulos Baixados Manualmente',
    endpoint: '/isp/reports/financeiro/boletos-baixados',
    type: 'financeiro_boletos_baixados',
    dateRange: true,
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'payment_method', label: 'Forma' },
      { key: 'paid_at', label: 'Baixa em', format: 'datetime' },
      { key: 'paid_by', label: 'Baixado por' },
    ],
  },
  'financeiro/baixas-por-nas': {
    title: 'Baixas / Recebimentos por NAS',
    endpoint: '/isp/reports/financeiro/baixas-por-nas',
    type: 'financeiro_baixas_por_nas',
    dateRange: true,
    nasFilter: true,
    statusLabel: 'Forma',
    statusParam: 'payment_method',
    statusOptions: [
      { value: '', label: 'Todas' },
      { value: 'pix', label: 'PIX' },
      { value: 'dinheiro', label: 'Dinheiro/Loja' },
      { value: 'cartao', label: 'Cartao' },
      { value: 'boleto', label: 'Boleto' },
    ],
    defaultStatus: '',
    columns: [
      { key: 'nas_name', label: 'NAS' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'pppoe_username', label: 'Login PPPoE' },
      { key: 'amount', label: 'Valor', format: 'money' },
      { key: 'due_date', label: 'Vencimento', format: 'date' },
      { key: 'paid_at', label: 'Pago em', format: 'datetime' },
      { key: 'payment_method_label', label: 'Forma' },
      { key: 'gateway', label: 'Portador' },
      { key: 'paid_by', label: 'Baixado por' },
      { key: 'origin', label: 'Origem' },
    ],
  },
  'financeiro/faturamento-por-conta-portadora': {
    title: 'Faturamento por Conta Portadora',
    endpoint: '/isp/reports/financeiro/faturamento-por-conta-portadora',
    type: 'financeiro_faturamento_conta_portadora',
    dateRange: true,
    statusLabel: 'Gateway',
    statusParam: 'gateway',
    statusOptions: [
      { value: '', label: 'Todos' },
      { value: 'efi', label: 'Gerencianet Efi' },
      { value: 'asaas', label: 'Asaas' },
      { value: 'sicoob', label: 'Sicoob' },
      { value: 'internal', label: 'Cobranca Interna' },
    ],
    defaultStatus: '',
    columns: [
      { key: 'account_name', label: 'Conta Portadora' },
      { key: 'gateway_label', label: 'Gateway' },
      { key: 'account_status', label: 'Status' },
      { key: 'quantidade', label: 'Qtd. faturas' },
      { key: 'valor_total', label: 'Valor total', format: 'money' },
    ],
  },
  'financeiro/clientes-sem-fatura': {
    title: 'Clientes sem Fatura por POP',
    endpoint: '/isp/reports/financeiro/clientes-sem-fatura',
    type: 'financeiro_clientes_sem_fatura',
    popFilter: true,
    autoLoad: true,
    statusLabel: 'Situacao',
    statusParam: 'situation',
    statusOptions: [
      { value: '', label: 'Todas' },
      { value: 'sem_titulo', label: 'Sem titulos' },
      { value: 'sem_boleto', label: 'Titulos sem boleto' },
      { value: 'somente_cancelados', label: 'Somente cancelados' },
    ],
    defaultStatus: '',
    columns: [
      { key: 'pop_name', label: 'POP' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'contract_id', label: 'Contrato' },
      { key: 'plan_name', label: 'Plano' },
      { key: 'gateway_label', label: 'Gateway' },
      { key: 'account_name', label: 'Conta' },
      { key: 'situation', label: 'Situacao' },
      { key: 'titulos_sem_boleto', label: 'Titulos sem boleto' },
      { key: 'valor_sem_boleto', label: 'Valor', format: 'money' },
    ],
  },
  'financeiro/promessas-pagamento': {
    title: 'Promessas de Pagamento',
    endpoint: '/isp/reports/promessas-pagamento',
    type: 'financeiro_promessas_pagamento',
    dateRange: true,
    dateParams: { start: 'date_from', end: 'date_to' },
    statusOptions: [
      { value: '', label: 'Todos' },
      { value: 'active', label: 'Ativas' },
      { value: 'fulfilled', label: 'Cumpridas' },
      { value: 'expired', label: 'Expiradas' },
      { value: 'cancelled', label: 'Canceladas' },
    ],
    columns: [
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'contract_number', label: 'Contrato' },
      { key: 'invoice_amount', label: 'Valor titulo', format: 'money' },
      { key: 'invoice_due_date', label: 'Vencimento titulo', format: 'date' },
      { key: 'promised_date', label: 'Data prometida', format: 'date' },
      { key: 'status_label', label: 'Status' },
      { key: 'created_by', label: 'Criado por' },
      { key: 'created_at', label: 'Criado em', format: 'datetime' },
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
    authSearchForm: true,
    nasFilter: true,
    formalHeader: true,
    columns: [
      { key: 'username', label: 'Usuario PPPoE' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'event_at', label: 'Data/Hora', format: 'datetime' },
      { key: 'event_type', label: 'Evento' },
      { key: 'ip_address', label: 'IP Atribuido' },
      { key: 'ipv6_prefix', label: 'IPv6 Prefix' },
      { key: 'ipv6_pd', label: 'IPv6 PD' },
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
    autoLoad: true,
    refreshIntervalMs: 30000,
    defaultStatus: 'online',
    statusOptions: [
      { value: 'online', label: 'Online' },
      { value: 'offline', label: 'Offline' },
      { value: 'suspended', label: 'Suspensos' },
      { value: 'cancelled', label: 'Cancelados' },
      { value: 'todos', label: 'Todos' },
    ],
    columns: [
      { key: 'nas_name', label: 'NAS' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'pppoe_username', label: 'Login' },
      { key: 'ip_address', label: 'IP' },
      { key: 'interface_name', label: 'Interface' },
      { key: 'connected_at', label: 'Conectado em', format: 'datetime' },
      {
        key: 'connection_status',
        label: 'Status',
        showWhenStatus: 'todos,suspended,cancelled',
      },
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
  'fiscal/nfcom-autorizadas': {
    title: 'NFComs Autorizadas',
    endpoint: '/isp/reports/fiscal/nfcom-autorizadas',
    type: 'fiscal_nfcom_autorizadas',
    dateRange: true,
    columns: [
      { key: 'numero', label: 'Numero' },
      { key: 'serie', label: 'Serie' },
      { key: 'competencia', label: 'Competencia' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'chave_acesso', label: 'Chave de Acesso' },
      { key: 'protocolo', label: 'Protocolo' },
      { key: 'valor', label: 'Valor', format: 'money' },
      { key: 'ambiente', label: 'Ambiente' },
      { key: 'emitida_at', label: 'Emitida em', format: 'datetime' },
    ],
  },
  'fiscal/nfcom-rejeitadas': {
    title: 'NFComs Rejeitadas',
    endpoint: '/isp/reports/fiscal/nfcom-rejeitadas',
    type: 'fiscal_nfcom_rejeitadas',
    dateRange: true,
    columns: [
      { key: 'numero', label: 'Numero' },
      { key: 'serie', label: 'Serie' },
      { key: 'competencia', label: 'Competencia' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'valor', label: 'Valor', format: 'money' },
      { key: 'erro_codigo', label: 'Codigo Erro' },
      { key: 'erro_mensagem', label: 'Motivo Rejeicao' },
      { key: 'created_at', label: 'Tentativa em', format: 'datetime' },
    ],
  },
  'fiscal/nfcom-canceladas': {
    title: 'NFComs Canceladas',
    endpoint: '/isp/reports/fiscal/nfcom-canceladas',
    type: 'fiscal_nfcom_canceladas',
    dateRange: true,
    columns: [
      { key: 'numero', label: 'Numero' },
      { key: 'serie', label: 'Serie' },
      { key: 'competencia', label: 'Competencia' },
      { key: 'client_name', label: 'Cliente' },
      { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'chave_acesso', label: 'Chave de Acesso' },
      { key: 'valor', label: 'Valor', format: 'money' },
      { key: 'motivo_cancelamento', label: 'Motivo Cancelamento' },
      { key: 'cancelada_at', label: 'Cancelada em', format: 'datetime' },
    ],
  },
  'fiscal/nfcom-resumo-competencia': {
    title: 'Resumo NFCom por Competencia',
    endpoint: '/isp/reports/fiscal/nfcom-resumo-competencia',
    type: 'fiscal_nfcom_resumo_competencia',
    columns: [
      { key: 'competencia', label: 'Competencia' },
      { key: 'status', label: 'Status' },
      { key: 'quantidade', label: 'Quantidade' },
      { key: 'valor_total', label: 'Valor Total', format: 'money' },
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
      { href: '/relatorios/financeiro/baixas-por-nas', label: 'Baixas / Recebimentos por NAS' },
      { href: '/relatorios/financeiro/faturas-por-nas', label: 'Faturas por NAS' },
      { href: '/relatorios/financeiro/faturamento-por-conta-portadora', label: 'Faturamento por Conta Portadora' },
      { href: '/relatorios/financeiro/clientes-sem-fatura', label: 'Clientes sem Fatura por POP' },
      { href: '/relatorios/financeiro/promessas-pagamento', label: 'Promessas de Pagamento' },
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
      { href: '/relatorios/tecnico/tr069', label: 'TR-069' },
    ],
  },
  {
    label: 'FTTH',
    items: [
      { href: '/relatorios/ftth/onu', label: 'ONU' },
      { href: '/relatorios/ftth/onu-sinal', label: 'ONU Sinal' },
    ],
  },
  {
    label: 'Fiscal',
    items: [
      { href: '/relatorios/fiscal/nfcom-autorizadas', label: 'NFComs Autorizadas' },
      { href: '/relatorios/fiscal/nfcom-rejeitadas', label: 'NFComs Rejeitadas' },
      { href: '/relatorios/fiscal/nfcom-canceladas', label: 'NFComs Canceladas' },
      { href: '/relatorios/fiscal/nfcom-resumo-competencia', label: 'Resumo por Competencia' },
    ],
  },
];
