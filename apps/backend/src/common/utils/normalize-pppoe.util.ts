/** Login e senha PPPoE sempre em minusculas (RADIUS/Mikrotik case-sensitive em alguns cenarios). */

export function normalizePppoeCredential(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.toLocaleLowerCase('en-US');
}

export function normalizePppoeCredentialOrEmpty(value: string | null | undefined): string {
  return normalizePppoeCredential(value) || '';
}
