import { DataSource } from 'typeorm';
import { PROVIDER_SLUG_RE } from '../common/provider-slug';

/** Migration que adiciona TOTP + token_version em isp_users. Nao marcar released. */
export const ISP_TOTP_MIGRATION = 'v071';

const cache = new Map<string, boolean>();

export async function isIspTotpRolledOut(
  dataSource: DataSource,
  slug: string,
): Promise<boolean> {
  if (!slug || !PROVIDER_SLUG_RE.test(slug)) return false;
  if (cache.has(slug)) return cache.get(slug) as boolean;
  const [row] = await dataSource.query(
    `
    SELECT 1 AS ok
    FROM \`provix_core\`.\`schema_migrations\`
    WHERE slug = ? AND version = ? AND status = 'success'
    LIMIT 1
  `,
    [slug, ISP_TOTP_MIGRATION],
  );
  const ok = Boolean(row);
  cache.set(slug, ok);
  return ok;
}
