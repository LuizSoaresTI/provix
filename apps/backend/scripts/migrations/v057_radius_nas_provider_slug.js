/**
 * Provix — Migration v057
 * provix_radius.nas: provider_slug para isolamento de clients por container FreeRADIUS
 *
 * USO (srv-dev):
 *   node scripts/migrations/v057_radius_nas_provider_slug.js
 *
 * NAO aplicar em producao ate validacao.
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v057';
const SCRIPT_PATH = 'scripts/migrations/v057_radius_nas_provider_slug.js';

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
  console.log('\nAplicando v057 em: provix_radius.nas');

  if (!(await columnExists(conn, 'provix_radius', 'nas', 'provider_slug'))) {
    await conn.query(`
      ALTER TABLE \`provix_radius\`.\`nas\`
        ADD COLUMN \`provider_slug\` VARCHAR(100) NULL
          COMMENT 'Provedor dono deste NAS, para isolamento em containers dedicados'
          AFTER \`shortname\`
    `);
    console.log('  OK: ADD COLUMN provider_slug');
  } else {
    console.log('  SKIP: provider_slug ja existe');
  }

  const [upd] = await conn.query(`
    UPDATE \`provix_radius\`.\`nas\`
    SET provider_slug = 'bflink'
    WHERE shortname IN ('ne20-homolog', 'ne20-real-via-nat')
      AND (provider_slug IS NULL OR provider_slug = '')
  `);
  console.log(
    `  OK: backfill bflink em ne20-homolog / ne20-real-via-nat (affected=${upd.affectedRows ?? upd})`,
  );
}

async function run() {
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
      'provix_radius.nas.provider_slug (isolamento clients FreeRADIUS multi-container)',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv057 aplicada com sucesso (srv-dev / testing).');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
