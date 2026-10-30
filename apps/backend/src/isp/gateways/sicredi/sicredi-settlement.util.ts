import { timingSafeEqual } from 'crypto';

export type AcaoSicredi =
  | 'BAIXAR'
  | 'JA_PAGA'
  | 'PAGO_EM_CANCELADA'
  | 'VALOR_SUSPEITO'
  | 'ESTORNO_REABRIR'
  | 'ESTORNO_ALERTAR'
  | 'ESTORNO_AMBIGUO'
  | 'SEM_ACAO';

export interface FaturaDecisao {
  status: string;
  gateway: string;
  valorNominal: number;
  descontoAplicavel: number;
}

export interface ConsultaDecisao {
  liquidado: boolean;
  valorPago: number | null;
}

export interface ContaDecisao {
  reabrirFaturaEstorno: boolean;
}

function normalizarChave(nome: string): string {
  return nome.toLowerCase().replace(/[_-]/g, '');
}

function extrairTexto(body: unknown, chave: string): string | null {
  if (Array.isArray(body)) {
    for (const item of body) {
      const achado = extrairTexto(item, chave);
      if (achado) return achado;
    }
    return null;
  }
  if (!body || typeof body !== 'object') return null;
  for (const [nome, valor] of Object.entries(body as Record<string, unknown>)) {
    if (normalizarChave(nome) === chave && (typeof valor === 'string' || typeof valor === 'number')) {
      const texto = String(valor).trim();
      if (texto) return texto;
    }
    const interno = extrairTexto(valor, chave);
    if (interno) return interno;
  }
  return null;
}

export function extrairNossoNumero(body: unknown): string | null {
  const bruto = extrairTexto(body, 'nossonumero');
  if (!bruto) return null;
  const digitos = bruto.replace(/\D/g, '');
  return /^\d{9}$/.test(digitos) ? digitos : null;
}

export function extrairMovimento(body: unknown): string | null {
  return extrairTexto(body, 'movimento');
}

export function tokensIguais(recebido: string, esperado: string): boolean {
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function sanitizarHeaders(headers: Record<string, unknown>): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(headers || {})) {
    const chave = nome.toLowerCase();
    if (chave === 'authorization' || chave === 'cookie') continue;
    if (chave.includes('token') || chave.includes('key') || chave.includes('secret')) continue;
    if (typeof valor === 'string') saida[nome] = valor.slice(0, 300);
    else if (Array.isArray(valor)) saida[nome] = valor.map(String).join(',').slice(0, 300);
  }
  return saida;
}

export function mascararUrlWebhook(url: string): string {
  try {
    const parsed = new URL(url);
    const inicio = parsed.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
    return `${parsed.origin}/${inicio}/...`;
  } catch {
    return 'url-indisponivel';
  }
}

function centavos(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(valor * 100);
}

export function decidirAcao(
  fatura: FaturaDecisao,
  consulta: ConsultaDecisao,
  conta: ContaDecisao,
  movimento?: string | null,
): AcaoSicredi {
  const status = String(fatura.status || '').toLowerCase();
  const gateway = String(fatura.gateway || '').toLowerCase();
  const estorno = String(movimento || '').toUpperCase().includes('ESTORNO');
  if (estorno && consulta.liquidado) return 'ESTORNO_AMBIGUO';

  if (consulta.liquidado) {
    if (status === 'pending' || status === 'overdue') {
      const minimo = centavos(fatura.valorNominal) - centavos(fatura.descontoAplicavel) - 1;
      const pago = consulta.valorPago == null ? null : centavos(consulta.valorPago);
      if (pago == null || pago < minimo) return 'VALOR_SUSPEITO';
      return 'BAIXAR';
    }
    if (status === 'paid') return 'JA_PAGA';
    if (status === 'cancelled') return 'PAGO_EM_CANCELADA';
    return 'SEM_ACAO';
  }

  if (status === 'paid' && gateway === 'sicredi') {
    return conta.reabrirFaturaEstorno ? 'ESTORNO_REABRIR' : 'ESTORNO_ALERTAR';
  }
  return 'SEM_ACAO';
}

export function erroSeguro(err: unknown): string {
  const texto = err instanceof Error ? err.message : 'Falha ao processar webhook Sicredi';
  return texto
    .replace(/access_token|refresh_token|x-api-key|authorization|bearer\s+[a-z0-9._-]+/gi, '[redigido]')
    .slice(0, 500);
}
