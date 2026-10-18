/**
 * Provix — Migration v085
 * Data do acordo na fatura nova e vinculo nas faturas substituidas.
 *
 * USO:
 *   node scripts/migrations/v085_invoice_agreement.js --slug=bflink
 *   node scripts/migrations/v085_invoice_agreement.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v085';
const SCRIPT_PATH = 'scripts/migrations/v085_invoice_agreement.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.invoices`);
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`invoices\`
      ADD COLUMN IF NOT EXISTS \`agreement_at\` DATETIME NULL COMMENT 'Data em que o titulo de acordo foi gerado',
      ADD COLUMN IF NOT EXISTS \`agreement_invoice_id\` INT UNSIGNED NULL COMMENT 'Titulo de acordo que substituiu este titulo',
      ADD INDEX IF NOT EXISTS \`idx_invoices_agreement_at\` (\`agreement_at\`)
  `);
  console.log('  OK: agreement_at, agreement_invoice_id');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v085_invoice_agreement.js --slug=bflink | --all');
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
    [VERSION, 'Titulo de acordo — agreement_at e agreement_invoice_id', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v085.');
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
