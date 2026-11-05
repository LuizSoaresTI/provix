import { DataSource } from 'typeorm';

/** Mesmo criterio de invoices.service columnExists (agreement_at / agreement_invoice_id). */
export async function oltColumnExists(
  dataSource: DataSource,
  schema: string,
  column: string,
): Promise<boolean> {
  const rows = await dataSource.query(
    `SELECT 1 AS ok FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'olts' AND COLUMN_NAME = ? LIMIT 1`,
    [schema, column],
  );
  return rows.length > 0;
}

export async function oltWanColumnFlags(
  dataSource: DataSource,
  schema: string,
): Promise<{ gemport: boolean; tr069: boolean }> {
  const [gemport, tr069] = await Promise.all([
    oltColumnExists(dataSource, schema, 'default_gemport'),
    oltColumnExists(dataSource, schema, 'tr069_profile_id'),
  ]);
  return { gemport, tr069 };
}

export function oltWanSelectList(
  flags: { gemport: boolean; tr069: boolean },
  alias = '',
): string {
  const prefix = alias ? `${alias}.` : '';
  const gemport = flags.gemport ? `${prefix}default_gemport` : 'NULL AS default_gemport';
  const tr069 = flags.tr069 ? `${prefix}tr069_profile_id` : 'NULL AS tr069_profile_id';
  return `${gemport}, ${tr069}`;
}
