/** Alfabeto de slug de provedor: letras, numeros, hifen e underscore. */
export const PROVIDER_SLUG_RE = /^[a-z0-9_-]+$/i;

export function isValidProviderSlugFormat(slug: unknown): boolean {
  const normalized = String(slug ?? '');
  return Boolean(normalized) && PROVIDER_SLUG_RE.test(normalized);
}
