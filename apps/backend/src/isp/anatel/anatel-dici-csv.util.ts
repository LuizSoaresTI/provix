/** Layout SCM — Manual Coleta de Acessos (Despacho 16/2020/SUE), secao 7. */
export const ANATEL_DICI_SCM_CSV_HEADER =
  'CNPJ;ANO;MES;COD_IBGE;TIPO_CLIENTE;TIPO_ATENDIMENTO;TIPO_MEIO;TIPO_PRODUTO;TIPO_TECNOLOGIA;VELOCIDADE;ACESSOS';

export type DiciScmCsvRow = {
  cnpj: string;
  year: number;
  month: number;
  ibgeCode: string;
  clientType: string;
  attendanceType: string;
  accessMedium: string;
  productType: string;
  accessTechnology: string;
  velocityMbps: number;
  accessCount: number;
};

export function formatDiciReferenceMonth(month: number): string {
  return String(month);
}

export function formatDiciVelocityMbps(mbps: number | null | undefined): string {
  const value = Number(mbps ?? 0);
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (Number.isInteger(value)) return String(value);
  return String(value).replace('.', ',');
}

export function diciScmRowKey(row: Omit<DiciScmCsvRow, 'accessCount'>): string {
  return [
    row.cnpj,
    row.year,
    row.month,
    row.ibgeCode,
    row.clientType,
    row.attendanceType,
    row.accessMedium,
    row.productType,
    row.accessTechnology,
    formatDiciVelocityMbps(row.velocityMbps),
  ].join('|');
}

export function buildDiciScmCsvContent(rows: DiciScmCsvRow[]): string {
  const body = rows.map((row) =>
    [
      row.cnpj,
      row.year,
      formatDiciReferenceMonth(row.month),
      row.ibgeCode,
      row.clientType,
      row.attendanceType,
      row.accessMedium,
      row.productType,
      row.accessTechnology,
      formatDiciVelocityMbps(row.velocityMbps),
      row.accessCount,
    ].join(';'),
  );

  return `\uFEFF${[ANATEL_DICI_SCM_CSV_HEADER, ...body].join('\r\n')}\r\n`;
}

export function normalizeProviderCnpj(cnpj: string | null | undefined): string | null {
  const digits = String(cnpj || '').replace(/\D/g, '');
  return digits.length === 14 ? digits : null;
}

export function mapPersonTypeToDici(personType: string | null | undefined): string | null {
  const map: Record<string, string> = {
    pf: 'PF',
    pj: 'PJ',
    uso_proprio: 'UP',
  };
  return personType ? map[personType] || null : null;
}

export function mapAddressZoneToDici(zone: string | null | undefined): string | null {
  const map: Record<string, string> = {
    urbana: 'URBANO',
    rural: 'RURAL',
  };
  return zone ? map[zone] || null : null;
}
