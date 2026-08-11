/**
 * Normaliza MAC para AA:BB:CC:DD:EE:FF (varchar 17).
 * Retorna null se vazio ou formato invalido (nao lanca).
 */
export function normalizeMacAddress(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '');
  if (hex.length === 12) {
    return hex
      .toUpperCase()
      .match(/.{2}/g)!
      .join(':');
  }
  if (/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(raw)) {
    return raw.toUpperCase();
  }
  if (/^([0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}$/.test(raw)) {
    return raw.replace(/-/g, ':').toUpperCase();
  }
  return null;
}
