/**
 * Provix — Migration v011
 * Auditoria de cancelamento de titulos (invoices)
 *
 * USO:
 *   node scripts/migrations/v011_titulos_cancelamento.js --slug=bflink
 *   node scripts/migrations/v011_titulos_cancelamento.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v011';
const SCRIPT_PATH = 'scripts/migrations/v011_titulos_cancelamento.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v011 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`invoices\`
      ADD COLUMN IF NOT EXISTS \`cancelled_at\` DATETIME NULL COMMENT 'Data do cancelamento do titulo',
      ADD COLUMN IF NOT EXISTS \`cancelled_by\` VARCHAR(150) NULL COMMENT 'Usuario que cancelou',
      ADD COLUMN IF NOT EXISTS \`cancelled_by_id\` INT UNSIGNED NULL COMMENT 'ID do usuario que cancelou',
      ADD COLUMN IF NOT EXISTS \`cancellation_reason\` VARCHAR(500) NULL COMMENT 'Motivo do cancelamento'
  `);
  console.log('  OK: invoices — cancelled_at, cancelled_by, cancelled_by_id, cancellation_reason');

  console.log(`\n  v011 aplicada com sucesso em: ${schema}`);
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
      'Auditoria de cancelamento de titulos — cancelled_at, cancelled_by, cancellation_reason',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `,
      [VERSION],
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v011_titulos_cancelamento.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v011.');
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
      console.log(`OK: ${slug}`);
    } catch (err) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      console.error(`ERRO: ${slug} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigration v011 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
