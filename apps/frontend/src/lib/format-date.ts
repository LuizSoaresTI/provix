/**
 * Formata data civil brasileira sem recuar 1 dia.
 *
 * `new Date('2026-10-05')` e `2026-10-05T00:00:00.000Z` sao meia-noite UTC.
 * No fuso America/Sao_Paulo isso vira 04/10 21:00. Coluna DATE do MySQL
 * deve usar o YYYY-MM-DD, nao o relogio local do browser.
 */
export function formatDateBr(value?: string | Date | null): string {
  const parts = civilDateParts(value);
  if (parts) return formatCivilParts(parts[0], parts[1], parts[2]);
  if (value == null || value === '') return '—';

  const raw = value instanceof Date ? value.toISOString() : String(value).trim();
  const parsed =
    value instanceof Date
      ? value
      : new Date(raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function formatMonthYearBr(value?: string | Date | null): string {
  const parts = civilDateParts(value);
  if (parts) {
    return new Date(`${parts[0]}-${parts[1]}-${parts[2]}T12:00:00`).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
  }
  if (value == null || value === '') return '—';
  const raw = value instanceof Date ? value.toISOString() : String(value).trim();
  const parsed = new Date(raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
}

function civilDateParts(value?: string | Date | null): [string, string, string] | null {
  if (value == null || value === '') return null;
  const raw = value instanceof Date ? value.toISOString() : String(value).trim();
  if (!raw) return null;
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) return [dateOnly[1], dateOnly[2], dateOnly[3]];
  const utcMidnight = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T\s]00:00:00(?:\.0+)?Z?$/i);
  if (utcMidnight) return [utcMidnight[1], utcMidnight[2], utcMidnight[3]];
  return null;
}

function formatCivilParts(year: string, month: string, day: string): string {
  return new Date(`${year}-${month}-${day}T12:00:00`).toLocaleDateString('pt-BR');
}
