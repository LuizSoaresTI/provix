/**
 * Provix — Migration v052
 * provix_radius.radacct.nasportid VARCHAR(32) → VARCHAR(255)
 *
 * Motivo: NE20 envia NAS-Port-Id descritivo (slot/subslot/port/vlan/interfaceName)
 * maior que 32 chars → ERROR 1406 Data too long for column 'nasportid'.
 * 255 cobre Huawei e outros fabricantes (Cisco/Juniper).
 *
 * USO:
 *   node scripts/migrations/v052_radius_radacct_nasportid_varchar255.js --all
 *   node scripts/migrations/v052_radius_radacct_nasportid_varchar255.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v052';
const SCRIPT_PATH = 'scripts/migrations/v052_radius_radacct_nasportid_varchar255.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function getColumnType(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT COLUMN_TYPE, IS_NULLABLE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows[0] || null;
}

async function applyNasportidWiden(conn) {
  const schema = 'provix_radius';
  console.log(`\nAplicando v052 em: ${schema}.radacct`);

  const col = await getColumnType(conn, schema, 'radacct', 'nasportid');
  if (!col) {
    throw new Error('Coluna nasportid nao encontrada em radacct');
  }

  const type = String(col.COLUMN_TYPE || '').toLowerCase();
  if (type.includes('varchar(255)')) {
    console.log(`  SKIP: nasportid ja e ${col.COLUMN_TYPE}`);
    return;
  }

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`radacct\`
      MODIFY COLUMN \`nasportid\` VARCHAR(255) NULL
  `);
  console.log(`  OK: nasportid ${col.COLUMN_TYPE} → VARCHAR(255) NULL`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'radacct.nasportid VARCHAR(255) — NAS-Port-Id longo (NE20/Huawei)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    slugs = await getActiveSlugs(conn);
  } else {
    console.log(
      'Uso: node v052_radius_radacct_nasportid_varchar255.js --slug=bflink | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v052.');
    await conn.end();
    return;
  }

  console.log(`Provedores (registro): ${slugs.join(', ')}`);

  try {
    await applyNasportidWiden(conn);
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
  console.log('\nMigration v052 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
