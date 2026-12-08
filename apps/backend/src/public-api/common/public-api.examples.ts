export function jsonExample(example: unknown) {
  return { 'application/json': { example } };
}

export const CLIENT_LIST_ITEM = {
  id: 12,
  name: 'MARIA SILVA',
  cpf_cnpj: '12345678901',
  person_type: 'pf',
  email: 'maria@email.com',
  phone: '11999999999',
  whatsapp: '11999999999',
  status: 'active',
  address_city: 'SAO PAULO',
  address_state: 'SP',
  address_zip: '01001000',
  created_at: '2026-03-10T14:22:00.000Z',
};

export const CLIENT_LIST = {
  data: [CLIENT_LIST_ITEM],
  total: 1,
  page: 1,
  limit: 20,
  totalPages: 1,
};

export const CLIENT_DETAIL = {
  id: 12,
  name: 'MARIA SILVA',
  cpf_cnpj: '12345678901',
  person_type: 'pf',
  email: 'maria@email.com',
  phone: '11999999999',
  whatsapp: '11999999999',
  birth_date: '1990-05-20',
  status: 'active',
  address_street: 'RUA DAS FLORES',
  address_number: '100',
  address_complement: null,
  address_neighborhood: 'CENTRO',
  address_city: 'SAO PAULO',
  address_state: 'SP',
  address_zone: 'urbana',
  address_zip: '01001000',
  notes: null,
  created_at: '2026-03-10T14:22:00.000Z',
};

export const CONTRACT_ITEM = {
  id: 40,
  type: 'internet',
  status: 'active',
  start_date: '2026-03-10',
  end_date: null,
  price: '99.90',
  due_day: 10,
  pppoe_username: 'maria.silva',
  ip_address: null,
  service_plan_id: 3,
  pop_id: 1,
  mikrotik_synced: 1,
  created_at: '2026-03-10T14:30:00.000Z',
  is_online: true,
};

export const CONTRACT_DETAIL = {
  ...CONTRACT_ITEM,
  notes: null,
};

export const CONTRACT_ACTION = {
  message: 'Contrato suspenso com sucesso',
  status: 'suspended',
  mikrotikWarning: 'NAS offline — perfil PPPoE sera aplicado na proxima sincronizacao',
};

export const LOOKUP_CONTRACTS = [
  {
    contract_id: 40,
    client_id: 12,
    client_name: 'MARIA SILVA',
    cpf_cnpj: '12345678901',
    situacao: 'active',
    situacao_texto: 'Ativo',
    plan_name: '100 MEGA',
    due_day: 10,
    price: 99.9,
    open_invoices: 1,
    open_amount: 99.9,
    address: {
      street: 'RUA DAS FLORES',
      number: '100',
      complement: null,
      neighborhood: 'CENTRO',
      city: 'SAO PAULO',
      state: 'SP',
    },
  },
];

export const TITULAR = {
  contract_id: 40,
  client_id: 12,
  client_name: 'MARIA SILVA',
  cpf_cnpj: '12345678901',
};

export const POPS = [
  { id: 1, name: 'POP CENTRO' },
];

export const INVOICE_ITEM = {
  id: 880,
  contract_id: 40,
  client_id: 12,
  reference_month: '2026-10',
  amount: '99.90',
  discount: '0.00',
  fine: '0.00',
  interest: '0.00',
  total: '99.90',
  status: 'pending',
  due_date: '2026-10-10',
  paid_at: null,
  payment_method: null,
  gateway: 'interno',
  created_at: '2026-10-01T03:00:00.000Z',
};

export const INVOICE_DETAIL = {
  ...INVOICE_ITEM,
  pix_qrcode: '00020126...',
};

export const INVOICE_REPORT = {
  data: [
    {
      ...INVOICE_ITEM,
      cancelled_at: null,
      agreement_at: null,
      client_name: 'MARIA SILVA',
      cpf_cnpj: '12345678901',
      notes: null,
      pix_qrcode: '00020126...',
      boleto_barcode: '34191.79001 ...',
      boleto_link: null,
      vencido: false,
      dias_em_atraso: 0,
    },
  ],
  total: 1,
  page: 1,
  limit: 20,
  total_pages: 1,
};

export const TITULOS_PAGE = {
  paginacao: { offset: 0, limit: 250, parcial: 0, total: 1 },
  titulos: [
    {
      id: 880,
      clienteNome: 'MARIA SILVA',
      clienteCpfcnpj: '12345678901',
      clienteContrato: 40,
      portador: 'Banco local',
      numeroDocumento: 880,
      nossoNumero: '',
      link: 'https://app.provixisp.com.br/boleto/880',
      link_cobranca: 'https://app.provixisp.com.br/boleto/880',
      link_pdf: 'https://app.provixisp.com.br/api/v1/invoices/880/pdf',
      status: 'aberto',
      valor: 99.9,
      valorDesconto: 0,
      valorCorrigido: 99.9,
      valorPago: 0,
      valorPagoParcial: 0,
      codigoBarras: '34191790010104351004791020150008184210026000',
      linhaDigitavel: '34191.79001 01043.510047 91020.150008 1 84210026000',
      codigoPix: '00020126...',
      dataEmissao: '2026-10-01',
      dataVencimento: '2026-10-10',
      dataPagamento: '',
      dataCancelamento: '',
      demonstrativo: '',
      acordoPagamento: { acordados: [], cobrados: [] },
      usuario_baixa: '',
      vencido: false,
      dias_em_atraso: 0,
    },
  ],
};

export const PIX = {
  qrcode: '00020126...',
  qrcode_image: 'data:image/png;base64,...',
  tx_id: 'txid-exemplo',
  merchant_name: 'PROVEDOR',
  valor: '99.90',
  manual_settlement: true,
};

export const OCCURRENCE = {
  id: 15,
  number: '261023100000',
  contract_id: 40,
  type: 'remote',
  title: 'SEM INTERNET',
  description: 'Cliente relata queda desde a manha.',
  status: 'open',
  opened_by: 'api',
  opened_at: '2026-10-23T10:00:00.000Z',
  closed_at: null,
  resolution: null,
  scheduled_at: null,
};

export const OCCURRENCE_CREATED = {
  id: 15,
  number: '261023100000',
  message: 'Ocorrencia cadastrada com sucesso',
};

export const OCCURRENCE_CLOSED = {
  id: 16,
  number: '261023100100',
  status: 'closed',
};

export const OCCURRENCE_TYPES = [
  { id: 'remote', name: 'Remoto' },
  { id: 'presential', name: 'Presencial' },
];

export const SERVICE_ORDER = {
  id: 7,
  number: '100001',
  occurrence_id: 15,
  occurrence_number: '261023100000',
  occurrence_title: 'SEM INTERNET',
  occurrence_status: 'open',
  occurrence_type: 'remote',
  contract_id: 40,
  client_id: 12,
  client_name: 'MARIA SILVA',
  reason: 'SEM SINAL',
  complaint: 'Cliente sem internet',
  status: 'open',
  technician_id: null,
  technician_name: null,
  scheduled_at: null,
  created_at: '2026-10-23T10:05:00.000Z',
  updated_at: '2026-10-23T10:05:00.000Z',
};

export const SERVICE_ORDER_PAGE = {
  data: [SERVICE_ORDER],
  total: 1,
  page: 1,
  limit: 20,
  total_pages: 1,
};

export const PAYMENT_PROMISE = {
  id: 4,
  contract_id: 40,
  invoice_id: 880,
  client_id: 12,
  client_name: 'MARIA SILVA',
  cpf_cnpj: '12345678901',
  promised_date: '2026-10-25',
  status: 'active',
  invoice_amount: '99.90',
  invoice_due_date: '2026-10-10',
  invoice_status: 'pending',
  created_by_name: 'API publica',
  created_at: '2026-10-23T11:00:00.000Z',
  fulfilled_at: null,
  expired_at: null,
  cancelled_at: null,
  cancelled_by_name: null,
  contract_released: true,
  contract_reblocked: false,
  mikrotik_warning: null,
};

export const PAYMENT_PROMISE_PAGE = {
  data: [PAYMENT_PROMISE],
  total: 1,
  page: 1,
  limit: 20,
  total_pages: 1,
};

export const CONNECTION = {
  contract_id: 40,
  client_id: 12,
  client_name: 'MARIA SILVA',
  cpf_cnpj: '12345678901',
  plan_name: '100 MEGA',
  situacao: 'active',
  online: true,
  pppoe_username: 'maria.silva',
  ip_address: '100.69.1.10',
  ipv6_prefix: null,
  mac: 'AA:BB:CC:DD:EE:FF',
  uptime: '2d 03:11:00',
  download_bytes: 1048576,
  upload_bytes: 524288,
  nas_type: 'radius_nas',
  nas_host: '10.0.0.1',
  nas_port: 3799,
  pop_id: 1,
  pop_name: 'POP CENTRO',
  onu: {
    serial_number: 'HWTC12345678',
    olt_name: 'OLT-01',
    slot: 0,
    pon: 1,
    ont_id: 5,
    signal: -21.4,
    measured_at: '2026-10-23T09:00:00.000Z',
  },
  phones: ['11999999999'],
  email: 'maria@email.com',
  address: {
    street: 'RUA DAS FLORES',
    number: '100',
    complement: null,
    neighborhood: 'CENTRO',
    city: 'SAO PAULO',
    state: 'SP',
    zip: '01001000',
    lat: null,
    lng: null,
  },
  diagnostico: 'Cliente online.',
};

export const DIAGNOSIS = { msg: 'Cliente online.' };

export const ACTION_OK = {
  success: true,
  message: 'Operacao concluida.',
};

export const TRUST_RELEASE = {
  success: true,
  message: 'Contrato reativado com sucesso',
  status: 'active',
};

export const ONU_STATUS = {
  contract_id: 40,
  provisioned: true,
  online: true,
  signal: -21.4,
  olt_rx_signal: -22.1,
  onu_tx_dbm: 2.1,
  phase_state: 'working',
  admin_state: 'up',
  serial_number: 'HWTC12345678',
  olt_id: 1,
  olt_name: 'OLT-01',
  slot: 0,
  port: 1,
  ont_id: 5,
  last_signal: -21.4,
  last_check: '2026-10-23T09:00:00.000Z',
  error: null,
};

export const WIFI_BODY = {
  novo_ssid: 'Casa',
  nova_senha: 'senha1234',
};

export const WIFI_UPDATED = {
  success: true,
  message: 'Wi-Fi atualizado no roteador.',
};

export const WIFI_QUEUED = {
  success: true,
  message: 'O roteador nao respondeu agora. A alteracao ficou na fila do GenieACS.',
};

export const TR069 = {
  found: true,
  manufacturer: 'HUAWEI',
  model: 'EG8145V5',
  serial_number: 'HWTC12345678',
  online: true,
  last_inform: '2026-10-23T12:00:00.000Z',
  pppoe_ip: '100.69.1.10',
  pppoe_login: 'maria.silva',
  dns: '8.8.8.8, 1.1.1.1',
  mac: 'AA:BB:CC:DD:EE:FF',
  nat: 'enabled',
  optical_rx_dbm: -21.4,
  optical_tx_dbm: 2.1,
  vlan: '100',
  message: 'Roteador encontrado no GenieACS.',
  networks: [
    { band: '2.4', ssid: 'CASA-WIFI', enabled: true, password: 'senha1234' },
    { band: '5', ssid: 'CASA-WIFI-5G', enabled: true, password: 'senha1234' },
  ],
};

export const DOCUMENT_SAVED = {
  id: 33,
  message: 'Documento salvo com sucesso',
};

export const PRE_CADASTRO_PLAN = {
  id: 3,
  name: '200 MEGAS',
  download_mbps: 200,
  upload_mbps: 100,
  price: '79.90',
};

export const PRE_CADASTRO_OPCOES_ATENDIDA = {
  served: true,
  city: 'Joao Camara',
  message: null,
  due_days: [5, 10, 15, 20, 30],
  plans: [PRE_CADASTRO_PLAN],
};

export const PRE_CADASTRO_OPCOES_FORA = {
  served: false,
  city: 'Mossoro',
  message: 'Infelizmente não atendemos a Mossoro.',
  due_days: [5, 10, 15, 20, 30],
  plans: [],
};

export const PRE_CADASTRO_LIST_ITEM = {
  id: 15,
  name: 'MARIA SILVA',
  cpf_cnpj: '123.456.789-09',
  phone: '84900000001',
  whatsapp: '84900000001',
  email: 'maria@email.com',
  address_city: 'JOAO CAMARA',
  address_state: 'RN',
  status: 'pending',
  client_id: null,
  created_at: '2026-11-27T18:00:00.000Z',
};

export const PRE_CADASTRO_LIST = {
  data: [PRE_CADASTRO_LIST_ITEM],
  total: 1,
  page: 1,
  limit: 20,
  totalPages: 1,
};

export const PRE_CADASTRO_DETAIL = {
  id: 15,
  name: 'MARIA SILVA',
  cpf_cnpj: '123.456.789-09',
  person_type: 'pf',
  rg: '1234567',
  inscricao_estadual: null,
  email: 'maria@email.com',
  phone: '84900000001',
  whatsapp: '84900000001',
  birth_date: '1990-05-20',
  address_street: 'RUA DAS FLORES',
  address_number: '100',
  address_complement: 'APTO 1',
  address_neighborhood: 'CENTRO',
  address_city: 'JOAO CAMARA',
  address_state: 'RN',
  address_ibge_code: '2405801',
  address_zone: 'urbana',
  address_zip: '59550-000',
  address_lat: -5.537,
  address_lng: -35.818,
  notes: 'CADASTRO PELO APP DO CLIENTE. PROGRAMA DE INDIQUE E GANHE. INDICACAO DE FULANO DE TAL, 50,00 REAIS.',
  service_plan_id: 3,
  service_plan_name: '200 MEGAS',
  service_plan_price: '79.90',
  due_day: 10,
  payment_method: 'carne',
  portal_password: '873058',
  status: 'pending',
  rejection_reason: null,
  client_id: null,
  contract_id: null,
  reviewed_by: null,
  reviewed_by_name: null,
  reviewed_at: null,
  created_at: '2026-11-27T18:00:00.000Z',
  updated_at: '2026-11-27T18:00:00.000Z',
};

export const PRE_CADASTRO_CREATED = {
  id: 15,
  status: 'pending',
  username: '123.456.789-09',
  portal_password: '873058',
  central_path: '/bflink/central/login',
};

export const PRE_CADASTRO_APPROVED = {
  id: 15,
  status: 'approved',
  client_id: 120,
  contract_id: 88,
};

export const CONSULTA = {
  total_clients: 1,
  total_contracts: 2,
  rows: [
    {
      client_id: 12,
      name: 'MARIA SILVA DOS SANTOS',
      cpf_cnpj: '123.456.789-09',
      contact: '(84)99999-0000',
      address: 'RUA DAS FLORES, 10, CASA, CENTRO',
      city: 'SAO JOSE DO CAMPESTRE',
      contracts: [
        {
          id: 450,
          plan_name: '150 MEGA',
          status: 'active',
          status_label: 'Ativo',
          connection: 'online',
          connection_label: 'Online',
          pop_name: 'CAMPESTRE',
          nas_name: 'BNG-CAMPESTRE',
          olt_name: '-',
          slot_pon: '-',
          portador: 'GERENCIANET_PF',
          created_at: '08/10/2026',
        },
        {
          id: 451,
          plan_name: '50 MEGA',
          status: 'suspended',
          status_label: 'Suspenso',
          connection: 'offline',
          connection_label: 'Offline',
          pop_name: 'CAMPESTRE',
          nas_name: 'BNG-CAMPESTRE',
          olt_name: 'OLT-HUAWEI',
          slot_pon: '1/1',
          portador: 'GERENCIANET_PF',
          created_at: '10/10/2026',
        },
      ],
    },
  ],
};
