import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  buildRadiusUsername,
  RADIUS_ACCT_NOT_STALE_SQL,
} from '../radius/huawei-vsa.util';

export type OnlineFlagRow = {
  id?: number | string;
  nas_type?: string | null;
  pppoe_username?: string | null;
  is_online?: boolean | null;
};

/**
 * Online/offline so no banco — sem chamada ao vivo ao equipamento.
 * radius_nas: radacct aberto + provider_slug + janela anti-fantasma (3h).
 * mikrotik_api: pppoe_sessions com disconnected_at IS NULL.
 */
export async function attachOnlineFlags<T extends OnlineFlagRow>(
  dataSource: DataSource,
  providerSlug: string,
  schema: string,
  rows: T[],
): Promise<(T & { is_online: boolean })[]> {
  if (!rows.length) return rows as (T & { is_online: boolean })[];

  const radiusUsernames = [
    ...new Set(
      rows
        .filter((r) => r.nas_type === 'radius_nas' && String(r.pppoe_username || '').trim())
        .map((r) => buildRadiusUsername(r.pppoe_username || '', providerSlug)),
    ),
  ].filter(Boolean);

  const mikrotikIds = rows
    .filter((r) => r.nas_type === 'mikrotik_api')
    .map((r) => r.id)
    .filter((id) => id != null);

  const onlineRadius = new Set<string>();
  const onlineMikrotik = new Set<string>();

  if (radiusUsernames.length) {
    const placeholders = radiusUsernames.map(() => '?').join(',');
    const onlineRows = await dataSource.query(
      `SELECT DISTINCT username FROM \`provix_radius\`.\`radacct\`
         WHERE provider_slug = ?
           AND acctstoptime IS NULL
           AND ${RADIUS_ACCT_NOT_STALE_SQL}
           AND username IN (${placeholders})`,
      [providerSlug, ...radiusUsernames],
    );
    for (const row of onlineRows) {
      if (row?.username) onlineRadius.add(String(row.username));
    }
  }

  if (mikrotikIds.length) {
    const placeholders = mikrotikIds.map(() => '?').join(',');
    const sessRows = await dataSource.query(
      `SELECT DISTINCT contract_id FROM \`${schema}\`.\`pppoe_sessions\`
         WHERE disconnected_at IS NULL AND contract_id IN (${placeholders})`,
      mikrotikIds,
    );
    for (const row of sessRows) {
      if (row?.contract_id != null) onlineMikrotik.add(String(row.contract_id));
    }
  }

  return rows.map((row) => {
    let is_online = false;
    if (row.nas_type === 'radius_nas') {
      const username = buildRadiusUsername(String(row.pppoe_username || ''), providerSlug);
      is_online = !!username && onlineRadius.has(username);
    } else if (row.nas_type === 'mikrotik_api') {
      is_online = onlineMikrotik.has(String(row.id));
    }
    row.is_online = is_online;
    return row as T & { is_online: boolean };
  });
}

/**
 * Falha em radacct/pppoe_sessions nao pode derrubar o caller.
 * is_online=null sinaliza status indisponivel; o restante do contrato segue.
 */
export async function attachOnlineFlagsSafe<T extends OnlineFlagRow>(
  dataSource: DataSource,
  providerSlug: string,
  schema: string,
  rows: T[],
  logger?: Logger,
): Promise<(T & { is_online: boolean | null })[]> {
  try {
    return await attachOnlineFlags(dataSource, providerSlug, schema, rows);
  } catch (err: any) {
    logger?.warn(
      `attachOnlineFlags falhou slug=${providerSlug}: ${err?.message || err}`,
    );
    return rows.map((row) => {
      row.is_online = null;
      return row as T & { is_online: boolean | null };
    });
  }
}
