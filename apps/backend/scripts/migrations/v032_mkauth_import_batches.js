/**
 * Provix — Migration v032 — Rastreamento de lotes MK-Auth
 *
 * USO:
 *   node scripts/migrations/v032_mkauth_import_batches.js --slug=bflink
 *   node scripts/migrations/v032_mkauth_import_batches.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureBatchTables } = require('../mkauth-import/batch-tracker');

const VERSION = 'v032';
const SCRIPT_PATH = 'scripts/migrations/v032_mkauth_import_batches.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v032 em: ${schema}`);
  await ensureBatchTables(conn, schema);
  console.log('  OK: mkauth_import_batches, mkauth_import_entities');
  console.log(`\n  v032 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'MK-Auth — tabelas de lote de importacao por provedor', SCRIPT_PATH],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v032_mkauth_import_batches.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor para v032.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyToSchema(conn, slug);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `,
        [slug, VERSION],
      );
    } catch (err) {
      console.error(`  ERRO em ${slug}: ${err.message}`);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'failed', ?)
        ON DUPLICATE KEY UPDATE status = 'failed', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
    }
  }

  await conn.end();
  console.log('\nv032 concluida.');
}

run().catch((err) => {
  console.error('ERRO fatal:', err.message);
  process.exit(1);
});
