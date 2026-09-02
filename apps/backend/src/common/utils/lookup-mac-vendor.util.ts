import { DataSource } from 'typeorm';
import { normalizeMacAddress } from './normalize-mac.util';

export type MacVendorMatch = {
  vendor: string;
  prefix_len: number;
};

/**
 * Bit U/L (locally administered) no segundo bit menos significativo do primeiro octeto.
 * MAC localmente administrado nao pertence a um bloco IEEE — lookup retorna null.
 */
export function isLocallyAdministeredMac(hex: string): boolean {
  if (!hex || hex.length < 2) return false;
  const firstByte = parseInt(hex.slice(0, 2), 16);
  if (Number.isNaN(firstByte)) return false;
  return (firstByte & 0x02) !== 0;
}

function macToHex(mac?: string | null): string | null {
  const normalized = normalizeMacAddress(mac);
  if (!normalized) return null;
  return normalized.replace(/:/g, '');
}

/**
 * Identifica o fabricante provavel pelo OUI IEEE (MA-S 36 bits, depois MA-M 28, depois MA-L 24).
 * Somente informativo — nunca lanca, nunca bloqueia. Sem match ou MAC local: null.
 */
export async function lookupMacVendor(
  dataSource: DataSource,
  mac?: string | null,
): Promise<MacVendorMatch | null> {
  const hex = macToHex(mac);
  if (!hex) return null;
  if (isLocallyAdministeredMac(hex)) return null;

  const prefixes = [hex.slice(0, 9), hex.slice(0, 7), hex.slice(0, 6)];

  try {
    const rows = await dataSource.query(
      `SELECT vendor, prefix_len
       FROM \`provix_core\`.\`mac_oui_vendors\`
       WHERE oui_prefix IN (?, ?, ?)
       ORDER BY prefix_len DESC
       LIMIT 1`,
      prefixes,
    );
    if (!rows?.length || !rows[0]?.vendor) return null;
    return {
      vendor: String(rows[0].vendor),
      prefix_len: Number(rows[0].prefix_len),
    };
  } catch {
    return null;
  }
}
