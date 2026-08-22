/**
 * Provix — Migration v062
 * schemas provider (contracts):
 *   skip_auto_billing TINYINT(1) NOT NULL DEFAULT 0
 *   Se 1, nao gera fatura (automatica ou manual) nem suspende automaticamente.
 *
 * USO:
 *   node scripts/migrations/v062_skip_auto_billing.js --slug=bflink
 *   node scripts/migrations/v062_skip_auto_billing.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v062';
const SCRIPT_PATH = 'scripts/migrations/v062_skip_auto_billing.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const COLUMN_SQL =
  "`skip_auto_billing` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Se 1, nao gera fatura (automatica ou manual) nem suspende automaticamente este contrato' AFTER `billing_address`";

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

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.contracts`);

  if (await columnExists(conn, schema, 'contracts', 'skip_auto_billing')) {
    console.log('  SKIP: skip_auto_billing ja existe');
    return;
  }

  await conn.query(
    `ALTER TABLE \`${schema}\`.\`contracts\` ADD COLUMN ${COLUMN_SQL}`,
  );
  console.log('  OK: ADD COLUMN skip_auto_billing');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v062_skip_auto_billing.js --slug=bflink | --all',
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
      'contracts.skip_auto_billing — nao cobrar / nao suspender por contrato',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v062.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await apply(conn, slug);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `,
        [slug, VERSION],
      );
      console.log(`OK: ${slug}`);
    } catch (err) {
      console.error(`ERRO ${slug}: ${err.message}`);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
