export interface PixQueryRange {
  inicio: Date;
  fim: Date;
}

const SAO_PAULO = 'America/Sao_Paulo';

/**
 * O GET /pix do Sicoob recusa inicio e fim em meses diferentes.
 * Cada fatia fica inteira num unico mes UTC e num unico mes em America/Sao_Paulo,
 * que e o que a API enxerga no ISO e no calendario de Brasilia.
 */
export function splitPixQueryRange(inicio: Date, fim: Date): PixQueryRange[] {
  const start = inicio.getTime();
  const end = fim.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];

  const cuts = new Set<number>([start, end]);
  addMonthBoundaries(start, end, 'UTC', cuts);
  addMonthBoundaries(start, end, SAO_PAULO, cuts);

  const points = [...cuts].sort((a, b) => a - b);
  const slices: PixQueryRange[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const sliceStart = points[i];
    const isLast = i === points.length - 2;
    const sliceEnd = isLast ? points[i + 1] : points[i + 1] - 1;
    if (sliceEnd >= sliceStart) {
      slices.push({ inicio: new Date(sliceStart), fim: new Date(sliceEnd) });
    }
  }
  return slices;
}

export function sameCalendarMonth(a: Date, b: Date, timeZone: string): boolean {
  const left = zonedParts(a, timeZone);
  const right = zonedParts(b, timeZone);
  return left.year === right.year && left.month === right.month;
}

function addMonthBoundaries(start: number, end: number, timeZone: string, cuts: Set<number>): void {
  const origin = zonedParts(new Date(start), timeZone);
  let year = origin.year;
  let monthIndex = origin.month - 1;

  for (let i = 0; i < 36; i += 1) {
    monthIndex += 1;
    if (monthIndex > 11) {
      monthIndex = 0;
      year += 1;
    }
    const boundary = zonedDateTimeToUtc(year, monthIndex, 1, 0, 0, 0, timeZone);
    if (boundary >= end) break;
    if (boundary > start) cuts.add(boundary);
  }
}

function zonedParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of formatted) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}

function zonedDateTimeToUtc(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, monthIndex, day, hour, minute, second);
  const offset = timeZoneOffsetMs(new Date(utcGuess), timeZone);
  const adjusted = utcGuess - offset;
  const offsetAfter = timeZoneOffsetMs(new Date(adjusted), timeZone);
  return utcGuess - offsetAfter;
}
