/**
 * Provix — Migration v058
 * schemas provider (nas):
 *   - radius_bloqueio_cidr: faixa IPv4 para alocar Framed-IP-Address na suspensao
 *     (padrao SGP — sem depender do estado interno do ip pool na NE20)
 *
 * USO:
 *   node scripts/migrations/v058_nas_radius_bloqueio_cidr.js --all
 *   node scripts/migrations/v058_nas_radius_bloqueio_cidr.js --slug=bflink
 *   node scripts/migrations/v058_nas_radius_bloqueio_cidr.js --slug=lv-telecom
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v058';
const SCRIPT_PATH = 'scripts/migrations/v058_nas_radius_bloqueio_cidr.js';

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

  if (!(await columnExists(conn, schema, 'nas', 'radius_bloqueio_cidr'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`nas\`
        ADD COLUMN \`radius_bloqueio_cidr\` VARCHAR(20) NULL DEFAULT '10.24.0.0/22'
          COMMENT 'Faixa de IP usada para calcular o IP de bloqueio (Framed-IP-Address), sem depender de pool na NE20'
          AFTER \`blocking_pool\`
    `);
    console.log('  OK: ADD COLUMN radius_bloqueio_cidr DEFAULT 10.24.0.0/22');
  } else {
    console.log('  SKIP: radius_bloqueio_cidr ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v058_nas_radius_bloqueio_cidr.js --slug=bflink | --slug=lv-telecom | --all',
    );
    process.exit(1);
  }

  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'released')
  `,
    [
      VERSION,
      'nas.radius_bloqueio_cidr (Framed-IP-Address de bloqueio, padrao SGP)',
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
    console.log('Nenhum provedor pendente para v058.');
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
