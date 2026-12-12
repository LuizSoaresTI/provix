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

export async function oltMonitorColumnFlags(dataSource: DataSource, schema: string) {
  const [community, port, version, monitor, pon] = await Promise.all([
    oltColumnExists(dataSource, schema, 'snmp_community'),
    oltColumnExists(dataSource, schema, 'snmp_port'),
    oltColumnExists(dataSource, schema, 'snmp_version'),
    oltColumnExists(dataSource, schema, 'monitor_enabled'),
    oltColumnExists(dataSource, schema, 'pon_standard'),
  ]);
  return { community, port, version, monitor, pon, ready: community && port && version && monitor && pon };
}

export function oltMonitorSelect(
  flags: { community: boolean; port: boolean; version: boolean; monitor: boolean; pon: boolean },
  alias = '',
): string {
  const prefix = alias ? `${alias}.` : '';
  const community = flags.community ? `${prefix}snmp_community` : 'NULL AS snmp_community';
  const port = flags.port ? `${prefix}snmp_port` : '161 AS snmp_port';
  const version = flags.version ? `${prefix}snmp_version` : "'2c' AS snmp_version";
  const monitor = flags.monitor ? `${prefix}monitor_enabled` : '1 AS monitor_enabled';
  const pon = flags.pon ? `${prefix}pon_standard` : "'gpon' AS pon_standard";
  return `${community}, ${port}, ${version}, ${monitor}, ${pon}`;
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
