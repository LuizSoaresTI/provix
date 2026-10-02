import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const DEFAULT_DUE_DAYS = [5, 10, 15, 20, 30];
export const MAX_DUE_DAY = 30;

export function parseDueDays(raw: unknown): number[] {
  if (raw == null || raw === '') return [...DEFAULT_DUE_DAYS];
  const days = String(raw)
    .split(',')
    .map((d) => Number(d.trim()))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= MAX_DUE_DAY);
  const unique = Array.from(new Set(days)).sort((a, b) => a - b);
  return unique.length ? unique : [...DEFAULT_DUE_DAYS];
}

export function serializeDueDays(days: number[]): string {
  const unique = Array.from(new Set(days.map(Number))).sort((a, b) => a - b);
  if (!unique.length) throw new BadRequestException('Selecione ao menos um dia de vencimento');
  if (unique.some((d) => !Number.isInteger(d) || d < 1 || d > MAX_DUE_DAY)) {
    throw new BadRequestException(`Dias de vencimento devem estar entre 1 e ${MAX_DUE_DAY}`);
  }
  return unique.join(',');
}

export async function getAllowedDueDays(dataSource: DataSource, schema: string): Promise<number[]> {
  try {
    const [row] = await dataSource.query(
      `SELECT allowed_due_days FROM \`${schema}\`.\`company_settings\` ORDER BY id DESC LIMIT 1`,
    );
    return parseDueDays(row?.allowed_due_days);
  } catch {
    return [...DEFAULT_DUE_DAYS];
  }
}

export async function assertAllowedDueDay(
  dataSource: DataSource,
  schema: string,
  dueDay: unknown,
): Promise<void> {
  const allowed = await getAllowedDueDays(dataSource, schema);
  if (!allowed.includes(Number(dueDay))) {
    throw new BadRequestException(
      `Dia de vencimento ${dueDay} nao esta liberado. Dias permitidos: ${allowed.join(', ')}`,
    );
  }
}
