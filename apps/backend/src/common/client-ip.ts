import { Request } from 'express';

function normalizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const ip = raw.trim();
  if (!ip) return null;
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  if (ip === '::1') return '127.0.0.1';
  return ip;
}

/** IP real do cliente (considera proxy Apache / X-Forwarded-For). */
export function getClientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const chain = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
      .split(',')
      .map((part) => normalizeIp(part))
      .filter(Boolean) as string[];
    if (chain.length > 0) return chain[0];
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    const normalized = normalizeIp(Array.isArray(realIp) ? realIp[0] : realIp);
    if (normalized) return normalized;
  }

  return normalizeIp(req.ip || req.socket?.remoteAddress || null);
}
