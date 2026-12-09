'use client';

import { useEffect, useState } from 'react';
import { getCompanySettings } from '@/lib/api';

export const DEFAULT_DUE_DAYS = [5, 10, 15, 20, 30];
export const MAX_DUE_DAY = 31;

export function normalizeDueDays(value: unknown): number[] {
  if (!Array.isArray(value)) return [...DEFAULT_DUE_DAYS];
  const days = Array.from(
    new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= MAX_DUE_DAY)),
  ).sort((a, b) => a - b);
  return days.length ? days : [...DEFAULT_DUE_DAYS];
}

export function useAllowedDueDays() {
  const [dueDays, setDueDays] = useState<number[]>(DEFAULT_DUE_DAYS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getCompanySettings()
      .then((r) => setDueDays(normalizeDueDays(r.data?.allowed_due_days)))
      .catch(() => setDueDays([...DEFAULT_DUE_DAYS]))
      .finally(() => setLoading(false));
  }, []);

  return { dueDays, loading };
}

export function pickDefaultDueDay(dueDays: number[], preferred = 10): number {
  return dueDays.includes(preferred) ? preferred : dueDays[0];
}
