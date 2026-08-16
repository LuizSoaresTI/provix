/**
 * Provix — Migration v055
 * schemas provider (nas):
 *   - radius_incoming_host: IP para CoA/Disconnect quando diferente do host (NAT)
 *   - radius_mac_check: opt-in para auto-bind de Calling-Station-Id
 *
 * USO:
 *   node scripts/migrations/v055_nas_radius_incoming_host_mac_check.js --all
 *   node scripts/migrations/v055_nas_radius_incoming_host_mac_check.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v055';
const SCRIPT_PATH = 'scripts/migrations/v055_nas_radius_incoming_host_mac_check.js';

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

  if (!(await columnExists(conn, schema, 'nas', 'radius_incoming_host'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`nas\`
        ADD COLUMN \`radius_incoming_host\` VARCHAR(100) NULL
          COMMENT 'IP para CoA/Disconnect, se diferente do host principal (cenarios de NAT)'
          AFTER \`host\`
    `);
    console.log('  OK: ADD COLUMN radius_incoming_host');
  } else {
    console.log('  SKIP: radius_incoming_host ja existe');
  }

  if (!(await columnExists(conn, schema, 'nas', 'radius_mac_check'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`nas\`
        ADD COLUMN \`radius_mac_check\` TINYINT(1) NOT NULL DEFAULT 0
          COMMENT 'Se 1, trava automaticamente o MAC do cliente na primeira conexao (Calling-Station-Id)'
          AFTER \`radius_incoming_host\`
    `);
    console.log('  OK: ADD COLUMN radius_mac_check DEFAULT 0');
  } else {
    console.log('  SKIP: radius_mac_check ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v055_nas_radius_incoming_host_mac_check.js --slug=bflink | --all',
    );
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
      'nas.radius_incoming_host + nas.radius_mac_check (CoA NAT / MAC opt-in)',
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
    console.log('Nenhum provedor pendente para v055.');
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
