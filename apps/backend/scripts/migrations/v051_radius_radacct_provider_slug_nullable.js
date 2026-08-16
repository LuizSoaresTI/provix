/**
 * Provix — Migration v051
 * provix_radius.radacct.provider_slug → NULL
 *
 * Motivo: queries padrao do FreeRADIUS (accounting INSERT/UPDATE) nao enviam
 * provider_slug. Com NOT NULL o INSERT falhava apos a v050 completar as demais colunas.
 *
 * USO:
 *   node scripts/migrations/v051_radius_radacct_provider_slug_nullable.js --all
 *   node scripts/migrations/v051_radius_radacct_provider_slug_nullable.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v051';
const SCRIPT_PATH = 'scripts/migrations/v051_radius_radacct_provider_slug_nullable.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function getColumnNullable(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT IS_NULLABLE, COLUMN_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows[0] || null;
}

async function applyNullableProviderSlug(conn) {
  const schema = 'provix_radius';
  console.log(`\nAplicando v051 em: ${schema}.radacct`);

  const col = await getColumnNullable(conn, schema, 'radacct', 'provider_slug');
  if (!col) {
    throw new Error('Coluna provider_slug nao encontrada em radacct');
  }

  if (String(col.IS_NULLABLE).toUpperCase() === 'YES') {
    console.log('  SKIP: provider_slug ja e NULL');
    return;
  }

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`radacct\`
      MODIFY COLUMN \`provider_slug\` VARCHAR(100) NULL
  `);
  console.log('  OK: provider_slug VARCHAR(100) NULL');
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
      'radacct.provider_slug NULL — FreeRADIUS accounting nao envia a coluna',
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
      'Uso: node v051_radius_radacct_provider_slug_nullable.js --slug=bflink | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v051.');
    await conn.end();
    return;
  }

  console.log(`Provedores (registro): ${slugs.join(', ')}`);

  try {
    await applyNullableProviderSlug(conn);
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
  console.log('\nMigration v051 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
