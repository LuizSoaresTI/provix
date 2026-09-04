/**
 * Variaveis minimas suportadas pelos templates de mensageria.
 * A convencao de chaves duplas ({{var}}) e a mesma do TemplatesService dos
 * contratos — o SGP usa chave simples, aqui seguimos o padrao interno.
 */
export const MESSAGING_TEMPLATE_VARS = [
  'cliente',
  'valor',
  'vencimento',
  'link',
  'pdf',
  'contrato_id',
] as const;

export type MessagingTemplateVar = (typeof MESSAGING_TEMPLATE_VARS)[number];

/** Pontuacao tipografica que nao existe no GSM 7-bit e tem equivalente direto. */
const TYPOGRAPHIC_REPLACEMENTS: Array<[RegExp, string]> = [
  [/[\u2018\u2019\u201A\u201B\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u201F\u2033]/g, '"'],
  [/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-'],
  [/\u2026/g, '...'],
  [/\u00BA/g, 'o'],
  [/\u00AA/g, 'a'],
  [/[\u00B0\u00AD]/g, ''],
  [/\u00A0/g, ' '],
];

/** Allowlist do GSM 7-bit basico (GSM 03.38), sem a tabela estendida. */
const GSM_ALLOWED = /[^A-Za-z0-9@\u00A3$\u00A5 \r\n!"#\u00A4%&'()*+,\-./:;<=>?\u00A1\u00A7\u00BF_]/g;

/**
 * Deixa a mensagem compativel com o GSM 7-bit: remove acentos/diacriticos e
 * qualquer caractere fora da tabela basica, preservando pontuacao comum.
 */
export function normalizeMessage(text: string): string {
  if (!text) return '';

  let output = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  for (const [pattern, replacement] of TYPOGRAPHIC_REPLACEMENTS) {
    output = output.replace(pattern, replacement);
  }

  return output.replace(GSM_ALLOWED, '').trim();
}

/**
 * Substitui variaveis no formato {{variavel}}. As chaves de `vars` podem vir
 * com ou sem as chaves duplas. Variaveis nao informadas ficam intactas, para
 * que um template mal configurado seja visivel no log de envio.
 */
export function fillMessageTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  if (!template) return '';

  let filled = template;
  for (const [key, value] of Object.entries(vars || {})) {
    const token = key.startsWith('{{') ? key : `{{${key}}}`;
    filled = filled.split(token).join(value ?? '');
  }
  return filled;
}

/**
 * Normaliza um numero de telefone brasileiro para o formato DDI+DDD+numero
 * (ex: 5584981047981), que e o formato esperado pela maioria dos provedores
 * de SMS/WhatsApp (incluindo Evolution API). Idempotente: se o numero ja
 * tiver o 55 na frente (12 ou 13 digitos), nao duplica.
 */
export function normalizePhoneBr(raw: string): string {
  if (!raw) return '';

  const digits = raw.replace(/\D/g, '');

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }

  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  return digits;
}
