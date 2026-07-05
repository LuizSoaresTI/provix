/**
 * Provix — Migration v035
 * API Publica — chaves de API por provedor (provix_core)
 *
 * USO:
 *   node scripts/migrations/v035_isp_api_keys.js
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v035';
const SCRIPT_PATH = 'scripts/migrations/v035_isp_api_keys.js';

async function applyCore(conn) {
  console.log('\nAplicando v035 em: provix_core');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`isp_api_keys\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_id\` CHAR(36) NOT NULL,
      \`provider_slug\` VARCHAR(100) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`token_hash\` VARCHAR(255) NOT NULL,
      \`token_preview\` VARCHAR(16) NOT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`last_used_at\` DATETIME NULL,
      \`created_by\` VARCHAR(100) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`revoked_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_token_hash\` (\`token_hash\`),
      INDEX \`idx_provider_slug\` (\`provider_slug\`),
      INDEX \`idx_is_active\` (\`is_active\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_core.isp_api_keys');
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO \`provix_core\`.\`schema_migration_versions\`
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'API Publica — chaves de API por provedor',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv035 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
