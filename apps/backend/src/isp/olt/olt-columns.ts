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
): Promise<{ gemport: boolean; tr069: boolean; wanProfile: boolean }> {
  const [gemport, tr069, wanProfile] = await Promise.all([
    oltColumnExists(dataSource, schema, 'default_gemport'),
    oltColumnExists(dataSource, schema, 'tr069_profile_id'),
    oltColumnExists(dataSource, schema, 'wan_profile_id'),
  ]);
  return { gemport, tr069, wanProfile };
}

export function oltWanSelectList(
  flags: { gemport: boolean; tr069: boolean; wanProfile: boolean },
  alias = '',
): string {
  const prefix = alias ? `${alias}.` : '';
  const gemport = flags.gemport ? `${prefix}default_gemport` : 'NULL AS default_gemport';
  const tr069 = flags.tr069 ? `${prefix}tr069_profile_id` : 'NULL AS tr069_profile_id';
  const wanProfile = flags.wanProfile ? `${prefix}wan_profile_id` : 'NULL AS wan_profile_id';
  return `${gemport}, ${tr069}, ${wanProfile}`;
}

export async function oltAccessColumnFlags(
  dataSource: DataSource,
  schema: string,
): Promise<{ access: boolean }> {
  return { access: await oltColumnExists(dataSource, schema, 'access_protocol') };
}

/** Coluna ausente (migration v095 ainda nao rodou) le como ssh. */
export function oltAccessSelect(exists: boolean, alias = ''): string {
  if (!exists) return "'ssh' AS access_protocol";
  const prefix = alias ? `${alias}.` : '';
  return `${prefix}access_protocol`;
}
