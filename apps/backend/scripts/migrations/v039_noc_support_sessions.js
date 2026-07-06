/**
 * Provix — Migration v039
 * Tabela central noc_support_sessions (provix_core) — auditoria impersonation NOC
 *
 * USO:
 *   node scripts/migrations/v039_noc_support_sessions.js
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v039';
const SCRIPT_PATH = 'scripts/migrations/v039_noc_support_sessions.js';

async function applyCore(conn) {
  console.log('\nAplicando v039 em: provix_core');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`noc_support_sessions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`noc_user_id\` INT UNSIGNED NOT NULL,
      \`noc_user_name\` VARCHAR(150) NOT NULL,
      \`provider_id\` CHAR(36) NOT NULL,
      \`provider_slug\` VARCHAR(80) NOT NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_name\` VARCHAR(150) NOT NULL,
      \`reason\` VARCHAR(255) NOT NULL,
      \`exchange_token_jti\` CHAR(36) NOT NULL,
      \`generated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`exchanged_at\` DATETIME NULL,
      \`session_expires_at\` DATETIME NULL,
      \`ip_address\` VARCHAR(45) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_exchange_token_jti\` (\`exchange_token_jti\`),
      INDEX \`idx_noc_user_id\` (\`noc_user_id\`),
      INDEX \`idx_provider_slug\` (\`provider_slug\`),
      INDEX \`idx_generated_at\` (\`generated_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: noc_support_sessions criada');
}

async function run() {
  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'Tabela central noc_support_sessions — auditoria impersonation NOC',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv039 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
