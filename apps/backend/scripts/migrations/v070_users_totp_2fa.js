/**
 * Provix — Migration v070
 * provix_core.users: colunas TOTP 2FA do super_admin.
 * Nao altera isp_users nem o Portal.
 *
 * USO:
 *   node scripts/migrations/v070_users_totp_2fa.js --slug=bflink
 *   node scripts/migrations/v070_users_totp_2fa.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v070';
const SCRIPT_PATH = 'scripts/migrations/v070_users_totp_2fa.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const COLUMNS = [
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

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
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

async function applyCore(conn) {
  console.log('\nAplicando v070 em: provix_core.users');

  for (const col of COLUMNS) {
    if (await columnExists(conn, 'provix_core', 'users', col.name)) {
      console.log(`  SKIP: ${col.name} ja existe`);
      continue;
    }
    await conn.query(
      `ALTER TABLE \`provix_core\`.\`users\` ADD COLUMN ${col.sql}`,
    );
    console.log(`  OK: ADD COLUMN ${col.name}`);
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v070_users_totp_2fa.js --slug=bflink | --all');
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
      'provix_core.users — TOTP 2FA do super_admin (secret, pending, backup codes)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  console.log(`Provedores (registro): ${slugs.join(', ') || '(nenhum)'}`);

  try {
    await applyCore(conn);
  } catch (err) {
    console.error(`ERRO: ${err.message}`);
    for (const slug of slugs) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
    }
    await conn.end();
    process.exit(1);
  }

  for (const slug of slugs) {
    await conn.query(
      `
      INSERT INTO provix_core.schema_migrations (slug, version, status)
      VALUES (?, ?, 'success')
      ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
    `,
      [slug, VERSION],
    );
    console.log(`OK: ${slug} (registrado)`);
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
