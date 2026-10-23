import { createHash } from 'crypto';
import { ExecutionContext } from '@nestjs/common';
import { getClientIp } from '../common/client-ip';

/** Janela de 1 minuto. */
export const PUBLIC_API_TTL_MS = 60_000;

/** Teto do IP, somando todas as chaves e todas as rotas. */
export const PUBLIC_API_IP_LIMIT = 1000;

/** Teto do mesmo IP + mesma chave + mesma rota. */
export const PUBLIC_API_KEY_ROUTE_LIMIT = 300;

type RequestLike = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

export function clientIpTracker(req: RequestLike): string {
  return getClientIp(req as never) || req.ip || 'unknown';
}

/** Hash curto da chave. O token em claro nao entra na chave do contador. */
export function apiKeyTracker(req: RequestLike): string {
  const raw = req.headers?.authorization;
  const authorization = Array.isArray(raw) ? raw[0] : raw || '';
  const token = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : 'sem-chave';
  return createHash('sha256').update(token).digest('hex').slice(0, 16);
}

/**
 * Contador unico do IP, sem separar por rota.
 * O gerador padrao do Throttler inclui a rota; este nao.
 */
export function ipOnlyKey(
  _context: ExecutionContext,
  tracker: string,
  name: string,
): string {
  return createHash('sha256').update(`${name}:${tracker}`).digest('hex');
}
