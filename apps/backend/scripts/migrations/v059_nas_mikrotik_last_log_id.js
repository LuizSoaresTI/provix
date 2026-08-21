/**
 * Provix — Migration v059
 * schemas provider (nas):
 *   - mikrotik_last_log_id: ultimo .id de /log/print processado (cursor, evita reprocessar)
 *
 * USO:
 *   node scripts/migrations/v059_nas_mikrotik_last_log_id.js --all
 *   node scripts/migrations/v059_nas_mikrotik_last_log_id.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v059';
const SCRIPT_PATH = 'scripts/migrations/v059_nas_mikrotik_last_log_id.js';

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

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.nas`);

  if (!(await columnExists(conn, schema, 'nas', 'mikrotik_last_log_id'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`nas\`
        ADD COLUMN \`mikrotik_last_log_id\` VARCHAR(50) NULL DEFAULT NULL
          COMMENT 'Ultimo .id de log processado, para evitar reprocessamento'
          AFTER \`last_check_status\`
    `);
    console.log('  OK: ADD COLUMN mikrotik_last_log_id');
  } else {
    console.log('  SKIP: mikrotik_last_log_id ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v059_nas_mikrotik_last_log_id.js --slug=bflink | --all',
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
      'nas.mikrotik_last_log_id (cursor de /log/print para pppoe_auth_logs)',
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
    console.log('Nenhum provedor pendente para v059.');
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
