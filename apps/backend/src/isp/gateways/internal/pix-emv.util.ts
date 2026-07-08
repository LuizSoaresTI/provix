/** TLV EMV para PIX estatico/dinamico (padrao BACEN). */

function emvField(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) crc = (crc << 1) ^ 0x1021;
      else crc <<= 1;
    }
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function normalizeEmvText(text: string, maxLen: number): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

function isValidCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (base: number) => {
    let sum = 0;
    for (let i = 0; i < base; i++) sum += parseInt(cpf[i], 10) * (base + 1 - i);
    const mod = (sum * 10) % 11;
    return mod === 10 ? 0 : mod;
  };
  return calc(9) === parseInt(cpf[9], 10) && calc(10) === parseInt(cpf[10], 10);
}

function isBrazilianMobile(digits: string): boolean {
  if (digits.length !== 11 || digits[2] !== '9') return false;
  const ddd = parseInt(digits.slice(0, 2), 10);
  return ddd >= 11 && ddd <= 99;
}

export function formatPixKeyForEmv(pixKey: string, pixKeyType: string): string {
  const key = pixKey.trim();
  if (pixKeyType === 'phone') {
    const digits = key.replace(/\D/g, '');
    if (key.startsWith('+')) return key;
    if (digits.length === 13 && digits.startsWith('55')) return `+${digits}`;
    if (digits.length === 11) return `+55${digits}`;
    if (digits.length === 10) return `+55${digits}`;
    return `+55${digits}`;
  }
  if (pixKeyType === 'cpf' || pixKeyType === 'cnpj') {
    return key.replace(/\D/g, '');
  }
  return key;
}

export function buildInvoiceTxId(invoiceId: string | number): string {
  const clean = String(invoiceId).replace(/-/g, '').toUpperCase();
  return clean.replace(/[^a-zA-Z0-9]/g, '').slice(0, 25);
}

export function detectPixKeyType(pixKey: string): 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp' {
  const key = pixKey.trim();
  if (key.includes('@')) return 'email';
  if (key.startsWith('+')) return 'phone';

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRe.test(key)) return 'evp';

  const digits = key.replace(/\D/g, '');

  if (digits.length === 14) return 'cnpj';

  if (digits.length === 11) {
    if (isBrazilianMobile(digits) && !isValidCpf(digits)) return 'phone';
    if (isValidCpf(digits)) return 'cpf';
    if (isBrazilianMobile(digits)) return 'phone';
    return 'cpf';
  }

  if (digits.length >= 10 && digits.length <= 13) return 'phone';
  return 'evp';
}

export function resolvePixKeyType(
  pixKey: string,
  storedType?: string,
): 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp' {
  const detected = detectPixKeyType(pixKey);
  if (!storedType) return detected;
  if (storedType === 'cpf' && detected === 'phone') return 'phone';
  if (storedType === 'phone' && detected === 'cpf') return storedType;
  return storedType as 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';
}

export function generatePixPayload(
  pixKey: string,
  pixKeyType: string,
  merchantName: string,
  merchantCity: string,
  amount: number,
  txId: string,
): string {
  const gui = 'br.gov.bcb.pix';
  const resolvedType = resolvePixKeyType(pixKey, pixKeyType);
  const formattedKey = formatPixKeyForEmv(pixKey, resolvedType);
  const merchantAccount = emvField('00', gui) + emvField('01', formattedKey);

  const name = normalizeEmvText(merchantName, 25);
  const city = normalizeEmvText(merchantCity, 15);
  const tx = buildInvoiceTxId(txId) || 'PROVIX';

  // Point of Initiation 11 = PIX estatico (cobranca interna / chave + valor no EMV).
  // Nao usar 12 (dinamico): bancos consultam o PSP do recebedor e rejeitam se a
  // cobranca nao existir na API do banco (ex.: Inter — "pagamento rejeitado pelo PSP").
  let payload =
    emvField('00', '01') +
    emvField('01', '11') +
    emvField('26', merchantAccount) +
    emvField('52', '0000') +
    emvField('53', '986') +
    emvField('54', amount.toFixed(2)) +
    emvField('58', 'BR') +
    emvField('59', name) +
    emvField('60', city);

  const additionalData = emvField('05', tx);
  payload += emvField('62', additionalData);

  payload += '6304';
  return payload + crc16(payload);
}
