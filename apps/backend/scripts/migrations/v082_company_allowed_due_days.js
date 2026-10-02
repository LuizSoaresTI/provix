/**
 * Provix — Migration v082
 * company_settings.allowed_due_days — dias de vencimento liberados pelo provedor (CSV, ex: "5,10,15").
 * NULL = padrao do sistema (5,10,15,20,30).
 *
 * USO:
 *   node scripts/migrations/v082_company_allowed_due_days.js --slug=superget
 *   node scripts/migrations/v082_company_allowed_due_days.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v082';
const SCRIPT_PATH = 'scripts/migrations/v082_company_allowed_due_days.js';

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
  console.log(`\nAplicando ${VERSION} em: ${schema}.company_settings`);
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`company_settings\`
      ADD COLUMN IF NOT EXISTS \`allowed_due_days\` VARCHAR(100) NULL
        COMMENT 'Dias de vencimento liberados (CSV). NULL = padrao 5,10,15,20,30'
  `);
  console.log('  OK: allowed_due_days');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v082_company_allowed_due_days.js --slug=superget | --all');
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
    [VERSION, 'company_settings.allowed_due_days — dias de vencimento por provedor', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v082.');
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
