/**
 * Provix — Migration v069
 * provix_core.users.token_version — invalidacao de sessao JWT do super_admin
 * (pre-requisito do 2FA). Nao altera isp_users nem o Portal.
 *
 * USO:
 *   node scripts/migrations/v069_users_token_version.js --slug=bflink
 *   node scripts/migrations/v069_users_token_version.js --all
 *
 * ALTER e em provix_core. O --slug=bflink registra sucesso no gate de
 * homologacao (releaseVersion exige bflink). Nao aplicar --all em
 * producao sem autorizacao.
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v069';
const SCRIPT_PATH = 'scripts/migrations/v069_users_token_version.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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
  console.log('\nAplicando v069 em: provix_core.users');

  if (await columnExists(conn, 'provix_core', 'users', 'token_version')) {
    console.log('  SKIP: token_version ja existe');
    return;
  }

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`users\`
      ADD COLUMN \`token_version\` INT UNSIGNED NOT NULL DEFAULT 1
        COMMENT 'Incrementado no logout/troca de senha/2FA para invalidar JWTs anteriores'
  `);
  console.log('  OK: ADD COLUMN token_version');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v069_users_token_version.js --slug=bflink | --all');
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
      'provix_core.users.token_version — invalidacao de sessao JWT do super_admin',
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
