/**
 * Provix — Migration v057
 * provix_radius.nas: provider_slug para isolamento de clients por container FreeRADIUS
 *
 * USO:
 *   node scripts/migrations/v057_radius_nas_provider_slug.js --all
 *   node scripts/migrations/v057_radius_nas_provider_slug.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v057';
const SCRIPT_PATH = 'scripts/migrations/v057_radius_nas_provider_slug.js';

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
  if (!runAll && !targetSlug) {
    console.log('Uso: node v057_radius_nas_provider_slug.js --slug=bflink | --all');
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
      'provix_radius.nas.provider_slug (isolamento clients FreeRADIUS multi-container)',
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
