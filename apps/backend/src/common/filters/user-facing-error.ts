/** Mensagens de campo para a tela. Nao inclui SQL, valor digitado nem dado do cliente. */

const FIELD_LABELS: Record<string, string> = {
  addresszip: 'CEP',
  installaddresszip: 'CEP de instalacao',
  zipcode: 'CEP',
  cpfcnpj: 'CPF/CNPJ',
  addressstate: 'Estado',
  installaddressstate: 'Estado de instalacao',
  email: 'E-mail',
  phone: 'Telefone',
  whatsapp: 'WhatsApp',
  name: 'Nome',
  rg: 'RG',
  birthdate: 'Data de nascimento',
  addressstreet: 'Rua',
  installaddressstreet: 'Rua de instalacao',
  addressnumber: 'Numero',
  installaddressnumber: 'Numero de instalacao',
  addresscomplement: 'Complemento',
  installaddresscomplement: 'Complemento de instalacao',
  addressneighborhood: 'Bairro',
  installaddressneighborhood: 'Bairro de instalacao',
  addresscity: 'Cidade',
  installaddresscity: 'Cidade de instalacao',
  addressibgecode: 'Codigo IBGE',
  installaddressibgecode: 'Codigo IBGE de instalacao',
  inscricaoestadual: 'Inscricao estadual',
  notes: 'Observacao',
  pppoeusername: 'Login PPPoE',
  pppoepassword: 'Senha PPPoE',
  macaddress: 'MAC',
  persontype: 'Tipo de pessoa',
  addresszone: 'Zona',
  reason: 'Motivo',
  serviceplanid: 'Plano',
  dueday: 'Vencimento',
  popid: 'POP',
  nasid: 'NAS',
};

const CEP_FIELDS = new Set(['addresszip', 'installaddresszip', 'zipcode']);
const DOCUMENT_FIELDS = new Set(['cpfcnpj']);

type DriverShape = {
  errno?: number;
  code?: string;
  sqlMessage?: string;
  message?: string;
  driverError?: DriverShape;
};

export function fieldKey(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function fieldLabel(raw: string): string {
  const key = fieldKey(raw);
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = String(raw || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim();
  if (!words) return 'Campo';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function messageForField(raw: string, problem: 'invalid' | 'required' | 'duplicate'): string {
  const key = fieldKey(raw);
  const label = fieldLabel(raw);
  if (CEP_FIELDS.has(key)) {
    return 'CEP invalido. Informe 8 numeros, no formato 00000-000.';
  }
  if (DOCUMENT_FIELDS.has(key)) {
    if (problem === 'duplicate') return 'CPF/CNPJ ja cadastrado.';
    if (problem === 'required') return 'Informe um CPF ou CNPJ valido para cadastrar o cliente.';
    return 'CPF invalido. Corrija o documento para cadastrar o cliente.';
  }
  if (problem === 'required') return `Preencha o campo ${label}.`;
  if (problem === 'duplicate') return `Ja existe um cadastro com este ${label}.`;
  return `${label}: valor invalido.`;
}

export function messageForValidation(property: string, constraints: Record<string, string>): string {
  const keys = Object.keys(constraints || {});
  if (keys.includes('isNotEmpty') || keys.includes('isDefined')) {
    return messageForField(property, 'required');
  }
  return messageForField(property, 'invalid');
}

function driverOf(error: unknown): DriverShape {
  const err = (error || {}) as DriverShape;
  return err.driverError || err;
}

function columnFrom(sqlMessage: string): string | null {
  const match = sqlMessage.match(/column '([^']+)'/i);
  return match ? match[1] : null;
}

/** null quando o erro nao e de dado informado pelo usuario. */
export function messageForQueryFailure(error: unknown): { status: number; message: string } | null {
  const driver = driverOf(error);
  const errno = driver.errno;
  const code = driver.code || '';
  const sqlMessage = String(driver.sqlMessage || driver.message || (error as { message?: string })?.message || '');
  const column = columnFrom(sqlMessage);

  const tooLong = errno === 1406 || code === 'ER_DATA_TOO_LONG' || /Data too long for column/i.test(sqlMessage);
  const badValue = errno === 1366 || errno === 1292 || errno === 1264 || errno === 1265
    || code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD'
    || code === 'ER_TRUNCATED_WRONG_VALUE'
    || code === 'ER_DATA_OUT_OF_RANGE'
    || code === 'WARN_DATA_TRUNCATED'
    || /Incorrect |Data truncated|Out of range value/i.test(sqlMessage);
  const badNull = errno === 1048 || code === 'ER_BAD_NULL_ERROR' || /cannot be null/i.test(sqlMessage);
  const duplicate = errno === 1062 || code === 'ER_DUP_ENTRY' || /Duplicate entry/i.test(sqlMessage);
  const foreignKey = errno === 1451 || errno === 1452 || code === 'ER_ROW_IS_REFERENCED_2' || code === 'ER_NO_REFERENCED_ROW_2';
  const check = errno === 3819 || errno === 4025 || code === 'ER_CHECK_CONSTRAINT_VIOLATED' || code === 'ER_CONSTRAINT_FAILED';

  if (tooLong || badValue || check) {
    return {
      status: 400,
      message: column
        ? messageForField(column, 'invalid')
        : 'Um dos campos informados esta invalido.',
    };
  }
  if (badNull) {
    return {
      status: 400,
      message: column
        ? messageForField(column, 'required')
        : 'Falta um campo obrigatorio.',
    };
  }
  if (duplicate) {
    const keyHint = `${column || ''} ${sqlMessage}`;
    return {
      status: 409,
      message: /cpf|cnpj/i.test(keyHint)
        ? messageForField('cpf_cnpj', 'duplicate')
        : 'Ja existe um cadastro com esses dados.',
    };
  }
  if (foreignKey) {
    return { status: 400, message: 'Nao foi possivel gravar: um dado relacionado nao foi encontrado.' };
  }
  return null;
}
