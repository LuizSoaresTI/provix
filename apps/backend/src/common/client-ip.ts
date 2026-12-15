import { Request } from 'express';

function normalizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (!ip) return null;
  if (ip.startsWith('"') && ip.endsWith('"')) ip = ip.slice(1, -1);
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') return '127.0.0.1';
  return ip;
}

function isPublicIp(ip: string): boolean {
  if (ip.includes(':')) {
    const lower = ip.toLowerCase();
    if (lower === '::1') return false;
    if (lower.startsWith('fe80:')) return false;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return false;
    return true;
  }

  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  return true;
}

/**
 * IP da internet de quem chamou a rota.
 * O proxy acrescenta o endereco que ele viu no fim da cadeia. O primeiro
 * valor pode ser inventado pelo cliente, e um salto interno (10.42.0.1 no
 * k3s) nao e o cliente. Fica o ultimo IP publico da cadeia.
 */
export function getClientIp(req: Request): string | null {
  const candidates: string[] = [];
  const push = (raw: string | undefined | null) => {
    const ip = normalizeIp(raw);
    if (ip && !candidates.includes(ip)) candidates.push(ip);
  };

  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const text = Array.isArray(forwarded) ? forwarded.join(',') : forwarded;
    for (const part of text.split(',')) push(part);
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) push(Array.isArray(realIp) ? realIp[0] : realIp);
  push(req.ip || req.socket?.remoteAddress || null);

  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    if (isPublicIp(candidates[index])) return candidates[index];
  }
  return candidates[0] ?? null;
}
