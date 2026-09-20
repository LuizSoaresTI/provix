/**
 * Provix — Migration v080
 * invoices (contract_id, status, due_date) — dashboard da central
 *
 * USO:
 *   node scripts/migrations/v080_invoice_contract_status_due.js --slug=superget
 *   node scripts/migrations/v080_invoice_contract_status_due.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v080';
const SCRIPT_PATH = 'scripts/migrations/v080_invoice_contract_status_due.js';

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
      ADD INDEX IF NOT EXISTS \`idx_invoices_contract_status_due\`
        (\`contract_id\`, \`status\`, \`due_date\`)
  `);
  console.log('  OK: idx_invoices_contract_status_due');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v080_invoice_contract_status_due.js --slug=superget | --all');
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
    [VERSION, 'invoices (contract_id, status, due_date) — central do cliente', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v080.');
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
