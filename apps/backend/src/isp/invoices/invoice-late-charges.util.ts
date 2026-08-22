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

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function calculateLateCharges(
  amount: number,
  discount: number,
  dueDate: string | Date,
  asOfDate: Date = new Date(),
  settings?: LateChargeSettings,
): LateChargeResult {
  const finePerc = +(settings?.fine_percentage ?? '2');
  const interestDaily = +(settings?.interest_daily ?? '0.033');
  const due = startOfDay(new Date(dueDate));
  const today = startOfDay(asOfDate);

  if (today <= due) {
    return {
      fine: 0,
      interest: 0,
      total: +(amount - discount).toFixed(2),
      status: 'pending',
      daysLate: 0,
    };
  }

  const daysLate = Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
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
  asOfDate: Date = new Date(),
): boolean {
  if (status === 'paid' || status === 'cancelled') return false;
  return startOfDay(new Date(dueDate)) < startOfDay(asOfDate);
}
