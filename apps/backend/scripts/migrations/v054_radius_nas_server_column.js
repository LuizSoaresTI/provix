/**
 * Provix — Migration v054
 * provix_radius.nas: ADD COLUMN server (exigida pelo client_query do FreeRADIUS
 * quando read_clients = yes).
 *
 * USO:
 *   node scripts/migrations/v054_radius_nas_server_column.js --all
 *   node scripts/migrations/v054_radius_nas_server_column.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v054';
const SCRIPT_PATH = 'scripts/migrations/v054_radius_nas_server_column.js';
const SCHEMA = 'provix_radius';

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

async function apply(conn) {
  console.log(`\nAplicando ${VERSION} em: ${SCHEMA}.nas`);

  const exists = await columnExists(conn, SCHEMA, 'nas', 'server');
  if (exists) {
    console.log('  SKIP: coluna server ja existe');
    return;
  }

  await conn.query(`
    ALTER TABLE \`${SCHEMA}\`.\`nas\`
      ADD COLUMN \`server\` VARCHAR(64) NULL
        COMMENT 'Virtual server FreeRADIUS (client_query); NULL = default'
        AFTER \`secret\`
  `);
  console.log('  OK: ADD COLUMN server VARCHAR(64) NULL');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v054_radius_nas_server_column.js --slug=bflink | --all');
    process.exit(1);
  }

  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'provix_radius.nas ADD server — read_clients FreeRADIUS',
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
    await apply(conn);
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
