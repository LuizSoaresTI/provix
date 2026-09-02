/**
 * Provix — Migration v071
 * isp_users: token_version + colunas TOTP 2FA (self-service, sem bloqueio).
 *
 * FASEADA: so bflink e carlos-net. NAO ha --all. NAO marcar released —
 * createProviderSchema e applyVersionToAll so pegam status=released.
 *
 * USO:
 *   node scripts/migrations/v071_isp_users_totp_2fa.js --slug=bflink
 *   node scripts/migrations/v071_isp_users_totp_2fa.js --slug=carlos-net
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v071';
const SCRIPT_PATH = 'scripts/migrations/v071_isp_users_totp_2fa.js';
const ALLOWED_SLUGS = new Set(['bflink', 'carlos-net']);
const SLUG_RE = /^[a-z0-9_-]+$/i;

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const COLUMNS = [
  {
    name: 'token_version',
    sql: "`token_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'Incrementado no logout/2FA para invalidar JWTs anteriores'",
  },
  {
    name: 'totp_secret_encrypted',
    sql: "`totp_secret_encrypted` TEXT NULL COMMENT 'Segredo TOTP AES-256-GCM (ativo)'",
  },
  {
    name: 'totp_pending_secret_encrypted',
    sql: "`totp_pending_secret_encrypted` TEXT NULL COMMENT 'Segredo TOTP pendente de confirmacao'",
  },
  {
    name: 'totp_pending_expires_at',
    sql: '`totp_pending_expires_at` DATETIME NULL COMMENT \'Expiracao do setup pendente\'',
  },
  {
    name: 'totp_enabled',
    sql: '`totp_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT \'2FA TOTP ativo\'',
  },
  {
    name: 'totp_backup_codes_hashed',
    sql: '`totp_backup_codes_hashed` TEXT NULL COMMENT \'JSON de hashes bcrypt dos codigos de backup\'',
  },
];

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
    LIMIT 1
  `,
    [schema, table],
  );
  return rows.length > 0;
}

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v071 em: ${schema}.isp_users`);

  if (!(await tableExists(conn, schema, 'isp_users'))) {
    throw new Error(`Tabela isp_users nao existe em ${schema}`);
  }

  for (const col of COLUMNS) {
    if (await columnExists(conn, schema, 'isp_users', col.name)) {
      console.log(`  SKIP: ${col.name} ja existe`);
      continue;
    }
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`isp_users\` ADD COLUMN ${col.sql}`,
    );
    console.log(`  OK: ADD COLUMN ${col.name}`);
  }

  console.log(`  v071 aplicada com sucesso em: ${schema}`);
}

async function run() {
  if (runAll) {
    console.error(
      'v071 NAO aceita --all. Rollout faseado: use --slug=bflink ou --slug=carlos-net.',
    );
    process.exit(1);
  }
  if (!targetSlug || !SLUG_RE.test(targetSlug)) {
    console.log('Uso: node v071_isp_users_totp_2fa.js --slug=bflink');
    process.exit(1);
  }
  if (!ALLOWED_SLUGS.has(targetSlug)) {
    console.error(
      `v071 recusada: slug '${targetSlug}' fora da fase 1 (bflink, carlos-net).`,
    );
    process.exit(1);
  }

  const conn = await getConnection();
  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'isp_users — token_version + TOTP 2FA self-service (fase 1: bflink, carlos-net)',
      SCRIPT_PATH,
    ],
  );

  console.log(`Provedor (unico): ${targetSlug}`);

  try {
    await applyToSchema(conn, targetSlug);
    await conn.query(
      `
      INSERT INTO provix_core.schema_migrations (slug, version, status)
      VALUES (?, ?, 'success')
      ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
    `,
      [targetSlug, VERSION],
    );
    console.log(`OK: ${targetSlug}`);
  } catch (err) {
    console.error(`ERRO: ${targetSlug} — ${err.message}`);
    await conn.query(
      `
      INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
      VALUES (?, ?, 'error', ?)
      ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
    `,
      [targetSlug, VERSION, err.message],
    );
    await conn.end();
    process.exit(1);
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida! (status=testing, sem release)`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
