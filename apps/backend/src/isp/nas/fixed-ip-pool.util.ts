/**
 * Scan de IPs livres em faixa — mesmo padrao de allocateTunnelIp (vpn.service.ts),
 * adaptado para intervalo start/end por NAS.
 */

export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`IP invalido: ${ip}`);
  }
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

export function intToIp(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join('.');
}

export function isValidIpv4(ip: string): boolean {
  try {
    ipToInt(ip);
    return true;
  } catch {
    return false;
  }
}

export function listIpsInRange(start: string, end: string): string[] {
  const rangeStart = ipToInt(start);
  const rangeEnd = ipToInt(end);
  if (rangeStart > rangeEnd) {
    throw new Error('Inicio da faixa maior que o fim');
  }
  const ips: string[] = [];
  for (let current = rangeStart; current <= rangeEnd; current++) {
    ips.push(intToIp(current));
  }
  return ips;
}

/** Primeiro livre na faixa — scan sequencial como allocateTunnelIp. */
export function listAvailableIpsInRange(
  start: string,
  end: string,
  usedIps: Iterable<string>,
): string[] {
  const used = new Set(
    [...usedIps]
      .map((ip) => ip?.trim())
      .filter((ip): ip is string => !!ip),
  );
  const rangeStart = ipToInt(start);
  const rangeEnd = ipToInt(end);
  if (rangeStart > rangeEnd) {
    throw new Error('Inicio da faixa maior que o fim');
  }

  const available: string[] = [];
  for (let current = rangeStart; current <= rangeEnd; current++) {
    const candidate = intToIp(current);
    if (!isAssignableFixedHostIp(candidate)) continue;
    if (!used.has(candidate)) {
      available.push(candidate);
    }
  }
  return available;
}

export function isIpInRange(ip: string, start: string, end: string): boolean {
  const value = ipToInt(ip);
  return value >= ipToInt(start) && value <= ipToInt(end);
}

/** Host utilizavel em PPPoE — exclui .0 (rede) e .255 (broadcast). */
export function isAssignableFixedHostIp(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  const last = parseInt(parts[3], 10);
  if (Number.isNaN(last)) return false;
  return last !== 0 && last !== 255;
}

export function listAssignableIpsInRange(start: string, end: string): string[] {
  return listIpsInRange(start, end).filter(isAssignableFixedHostIp);
}
