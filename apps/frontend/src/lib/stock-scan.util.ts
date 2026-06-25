/** Extrai o codigo de tombamento de entrada pura ou URL completa (/e/{codigo}). */
export function extractTombamentoCode(input: string): string {
  const trimmed = input.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!trimmed) return '';

  const urlMatch = trimmed.match(/\/e\/([^/?#\s]+)/i);
  if (urlMatch) {
    return decodeURIComponent(urlMatch[1]);
  }

  return trimmed;
}
