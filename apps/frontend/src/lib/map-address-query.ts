export function buildMapAddressQuery(parts: {
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  const street = (parts.street || '').trim();
  const city = (parts.city || '').trim();
  if (!street || !city) return '';
  return [
    street,
    (parts.number || '').trim(),
    (parts.neighborhood || '').trim(),
    city,
    (parts.state || '').trim(),
  ]
    .filter(Boolean)
    .join(', ');
}

export function parseCoord(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}
