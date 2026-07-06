/**
 * Provix — Migration v034
 * Gateway Interno SaaS — merchant_address em saas_internal_billing_config (provix_core)
 *
 * USO:
 *   node scripts/migrations/v034_saas_billing_merchant_address.js --slug=bflink
 *   node scripts/migrations/v034_saas_billing_merchant_address.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v034';
const SCRIPT_PATH = 'scripts/migrations/v034_saas_billing_merchant_address.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyCore(conn) {
  console.log('\nAplicando v034 em: provix_core');

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`saas_internal_billing_config\`
      ADD COLUMN IF NOT EXISTS \`merchant_address\` VARCHAR(255) NULL
        COMMENT 'Endereco do NOC no cabecalho do PDF (opcional)'
      AFTER \`merchant_city\`
  `);
  console.log('  OK: saas_internal_billing_config.merchant_address');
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
      'Gateway Interno SaaS — merchant_address em saas_internal_billing_config',
      SCRIPT_PATH,
    ],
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
    await applyCore(conn);
    console.log('\nv034 aplicada com sucesso (provix_core).');
    console.log('Para registrar teste: --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor para v034.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);
  await applyCore(conn);

  for (const slug of slugs) {
    try {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `,
        [slug, VERSION],
      );
      console.log(`  OK: registro schema_migrations — ${slug}`);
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
  console.log('\nv034 concluida.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
