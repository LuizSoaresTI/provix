/**
 * Provix — Migration v027
 * Gateway Interno SaaS — tabela saas_internal_billing_config (provix_core)
 *
 * USO:
 *   node scripts/migrations/v027_saas_internal_billing_config.js
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v027';
const SCRIPT_PATH = 'scripts/migrations/v027_saas_internal_billing_config.js';

async function applyCore(conn) {
  console.log('\nAplicando v027 em: provix_core');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`saas_internal_billing_config\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`pix_key\` VARCHAR(255) NOT NULL,
      \`pix_key_type\` VARCHAR(20) NOT NULL,
      \`merchant_name\` VARCHAR(25) NOT NULL,
      \`merchant_city\` VARCHAR(15) NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_core.saas_internal_billing_config');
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
      'Gateway Interno SaaS — saas_internal_billing_config (provix_core)',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv027 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
