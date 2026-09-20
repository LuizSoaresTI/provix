export type LateChargeSettings = {
  fine_percentage?: string | number;
  interest_daily?: string | number;
};

export type LateChargeResult = {
  fine: number;
  interest: number;
  total: number;
  status: 'pending' | 'overdue';
  daysLate: number;
};

/** Fuso civil do faturamento brasileiro — vencido so no dia seguinte ao vencimento. */
export const BILLING_TZ = 'America/Sao_Paulo';

/**
 * Extrai YYYY-MM-DD de DATE do MySQL / ISO sem recuar 1 dia no Brasil.
 * `new Date('2026-09-15')` vira 14/09 21:00 BRT; nao usar startOfDay nisso.
 */
export function toDateOnlyString(value: string | Date): string {
  if (typeof value === 'string') {
    const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    value = new Date(value);
  }
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return '';
  if (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    return value.toISOString().slice(0, 10);
  }
  return value.toLocaleDateString('en-CA', { timeZone: BILLING_TZ });
}

/** Data civil de hoje (ou do instante informado) em America/Sao_Paulo. */
export function billingTodayString(asOf: Date | string = new Date()): string {
  if (typeof asOf === 'string') {
    const m = asOf.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m && !asOf.includes('T') && asOf.trim().length <= 10) {
      return `${m[1]}-${m[2]}-${m[3]}`;
    }
    asOf = new Date(asOf);
  }
  return asOf.toLocaleDateString('en-CA', { timeZone: BILLING_TZ });
}

function calendarDaysBetween(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const from = Date.UTC(y1, m1 - 1, d1);
  const to = Date.UTC(y2, m2 - 1, d2);
  return Math.round((to - from) / 86_400_000);
}

/** Titulo so e vencido a partir do dia seguinte ao vencimento. */
export function isDueDatePast(
  dueDate: string | Date,
  asOfDate: Date | string = new Date(),
): boolean {
  const due = toDateOnlyString(dueDate);
  const today = billingTodayString(asOfDate);
  return !!due && today > due;
}

export function calculateLateCharges(
  amount: number,
  discount: number,
  dueDate: string | Date,
  asOfDate: Date | string = new Date(),
  settings?: LateChargeSettings,
): LateChargeResult {
  const finePerc = +(settings?.fine_percentage ?? '2');
  const interestDaily = +(settings?.interest_daily ?? '0.033');
  const due = toDateOnlyString(dueDate);
  const today = billingTodayString(asOfDate);

  if (!due || today <= due) {
    return {
      fine: 0,
      interest: 0,
      total: +(amount - discount).toFixed(2),
      status: 'pending',
      daysLate: 0,
    };
  }

  const daysLate = calendarDaysBetween(due, today);
  const fine = amount * (finePerc / 100);
  const interest = amount * (interestDaily / 100) * daysLate;
  const total = amount - discount + fine + interest;

  return {
    fine: +fine.toFixed(2),
    interest: +interest.toFixed(2),
    total: +total.toFixed(2),
    status: 'overdue',
    daysLate,
  };
}

export function isInvoicePastDue(
  dueDate: string | Date,
  status: string,
  asOfDate: Date | string = new Date(),
): boolean {
  if (status === 'paid' || status === 'cancelled') return false;
  return isDueDatePast(dueDate, asOfDate);
}
