import { calculateLateCharges, toDateOnlyString } from '../invoices/invoice-late-charges.util';

/**
 * Variaveis dos templates de mensageria.
 * Aceita chave dupla ({{var}}, padrao interno) e chave simples ({var}, padrao SGP).
 */
export const MESSAGING_TEMPLATE_VARS = [
  'cliente',
  'cliente1',
  'cliente2',
  'idcontrato',
  'contrato_id',
  'idcliente',
  'titulo',
  'invoice_id',
  'valor',
  'valor_desc',
  'vencimento',
  'vencimento_original',
  'link',
  'link_cobranca',
  'link_pix',
  'linhadigitavel',
  'codigopix',
  'provedor',
  'pdf',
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
 * Substitui variaveis no formato {{variavel}} e {variavel}.
 * Chaves mais longas primeiro, para {cliente} nao cortar {cliente1}
 * e {link} nao cortar {link_cobranca}. Variaveis nao informadas ficam
 * intactas, para que um template mal configurado seja visivel no log.
 */
export function fillMessageTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  if (!template) return '';

  const keys = Object.keys(vars || {}).sort((a, b) => b.length - a.length);
  let filled = template;
  for (const key of keys) {
    const token = key.startsWith('{{') ? key : key.startsWith('{') ? key : '';
    const bare = token
      ? key.replace(/^\{\{/, '').replace(/\}\}$/, '').replace(/^\{/, '').replace(/\}$/, '')
      : key;
    const value = vars[key] ?? '';
    filled = filled.split(`{{${bare}}}`).join(value);
    filled = filled.split(`{${bare}}`).join(value);
  }
  return filled;
}

export function splitClientName(fullName: string): {
  cliente: string;
  cliente1: string;
  cliente2: string;
} {
  const cliente = String(fullName ?? '').trim();
  const parts = cliente.split(/\s+/).filter(Boolean);
  return {
    cliente,
    cliente1: parts[0] || '',
    cliente2: parts[1] || '',
  };
}

export function formatMessagingMoney(value: string | number): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `R$ ${safe.toFixed(2).replace('.', ',')}`;
}

export function formatMessagingDateBr(value: string | Date): string {
  const ymd = toDateOnlyString(value);
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

export type BillingTemplateContext = {
  clientName: string;
  contractId: number | string;
  clientId: number | string;
  invoiceId: number | string;
  amount: string | number;
  discount: string | number;
  total: string | number;
  dueDate: string | Date;
  link: string;
  linhaDigitavel?: string | null;
  pixCode?: string | null;
  providerName?: string;
  finePercentage?: number;
  interestDaily?: number;
};

/**
 * Monta as variaveis de um aviso de titulo.
 * {valor} permanece o total gravado na fatura.
 * {valor_desc} e o valor com desconto, ou corrigido com multa e juros se estiver em atraso.
 * {vencimento} e {vencimento_original} usam o vencimento da fatura.
 * {link}, {link_cobranca} e {link_pix} recebem o link da cobranca.
 */
export function buildBillingTemplateVars(
  input: BillingTemplateContext,
): Record<string, string> {
  const names = splitClientName(input.clientName);
  const amount = Number(input.amount ?? 0);
  const discount = Number(input.discount ?? 0);
  const total = Number(input.total ?? 0);
  const charges = calculateLateCharges(
    Number.isFinite(amount) ? amount : 0,
    Number.isFinite(discount) ? discount : 0,
    input.dueDate,
    new Date(),
    {
      fine_percentage: input.finePercentage,
      interest_daily: input.interestDaily,
    },
  );
  const due = formatMessagingDateBr(input.dueDate);
  const link = String(input.link ?? '').trim();
  const idContrato = String(input.contractId ?? '');
  const idCliente = String(input.clientId ?? '');
  const titulo = String(input.invoiceId ?? '');

  return {
    ...names,
    idcontrato: idContrato,
    contrato_id: idContrato,
    idcliente: idCliente,
    titulo,
    invoice_id: titulo,
    valor: formatMessagingMoney(Number.isFinite(total) ? total : 0),
    valor_desc: formatMessagingMoney(charges.total),
    vencimento: due,
    vencimento_original: due,
    link,
    link_cobranca: link,
    link_pix: link,
    linhadigitavel: String(input.linhaDigitavel ?? '').trim(),
    codigopix: String(input.pixCode ?? '').trim(),
    provedor: String(input.providerName ?? '').trim(),
  };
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
