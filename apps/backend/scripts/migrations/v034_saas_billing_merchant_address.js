/**
 * Provix — Migration v034
 * Gateway Interno SaaS — merchant_address em saas_internal_billing_config (provix_core)
 *
 * USO:
 *   node scripts/migrations/v034_saas_billing_merchant_address.js
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v034';
const SCRIPT_PATH = 'scripts/migrations/v034_saas_billing_merchant_address.js';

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

  await applyCore(conn);
  console.log('\nv034 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
