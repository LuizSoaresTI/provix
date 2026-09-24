const SKIP_KEYS = new Set([
  'email',
  'password',
  'password_hash',
  'login',
  'username',
  'user',
  'pppoe_user',
  'pppoe_username',
  'pppoe_login',
  'pppoe_password',
  'pppoe_pass',
  'cpf',
  'cnpj',
  'cpf_cnpj',
  'phone',
  'whatsapp',
  'zip',
  'zip_code',
  'cep',
  'address_zip',
  'mac',
  'serial',
  'sn',
  'onu_serial',
  'onu_sn',
  'hostname',
  'host',
  'ip',
  'ipv4',
  'ipv6',
  'fixed_ip',
  'token',
  'secret',
  'api_key',
  'client_secret',
  'url',
  'link',
  'href',
  'path',
  'slug',
  'status',
  'type',
  'role',
  'gateway',
  'payment_method',
  'method',
  'permissions',
  'template',
  'html',
  'pdf',
  'qrcode',
  'payload',
  'config',
  'script',
  'body',
  'content',
  'css',
  'sql',
  'txid',
  'pix_key',
  'pix_qrcode',
  'barcode',
  'boleto_pdf',
  'gateway_charge_id',
  'asaas_customer_id',
  'ibge_code',
  'address_ibge_code',
  'install_address_ibge_code',
  'ip_address',
  'mac_address',
  'interface_name',
]);

const SKIP_KEY_RE =
  /(email|password|login|username|pppoe|cpf|cnpj|phone|whatsapp|zip|cep|mac|serial|token|secret|api_key|url|host|ip_address|mac_address|interface|ipv?\d|slug|status|type|role|gateway|method|html|pdf|qrcode|payload|script|txid|barcode|ibge)/i;

const HUMAN_KEY_RE =
  /(^|_)(name|nome|description|descricao|notes?|observacao|observacoes|street|rua|neighborhood|bairro|city|cidade|complement|complemento|address|endereco|supplier|fornecedor|job_title|cargo|title|titulo|company|empresa|trade_name|razao_social|fantasia|message|mensagem|motivo|reason|subject|assunto|comment|comentario|label|full_name|client_name|user_name|paid_by|cancelled_by|os_default_note|footer_message|boleto_address|location|local|product|produto|unit)s?$/i;

const HUMAN_CAMEL_RE =
  /(Name|Nome|Description|Descricao|Notes?|Street|Rua|Neighborhood|Bairro|City|Cidade|Complement|Address|Endereco|Supplier|Title|Titulo|Company|Empresa|Message|Mensagem|Motivo|Subject|Comment|Label|Product|Produto)$/;

export function isHumanTextField(key: string): boolean {
  const normalized = key.replace(/-/g, '_');
  if (SKIP_KEYS.has(normalized.toLowerCase())) return false;
  if (SKIP_KEY_RE.test(normalized)) return false;
  return HUMAN_KEY_RE.test(normalized) || HUMAN_CAMEL_RE.test(key);
}

export function uppercasePtBr(value: string): string {
  return value.toLocaleUpperCase('pt-BR');
}

export function uppercaseHumanTextDeep<T>(value: T, key?: string): T {
  if (value == null) return value;
  if (typeof value === 'string') {
    if (key && isHumanTextField(key)) {
      return uppercasePtBr(value) as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => uppercaseHumanTextDeep(item, key)) as T;
  }
  if (typeof value === 'object') {
    if (Buffer.isBuffer(value)) return value;
    const out: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = uppercaseHumanTextDeep(childValue, childKey);
    }
    return out as T;
  }
  return value;
}
