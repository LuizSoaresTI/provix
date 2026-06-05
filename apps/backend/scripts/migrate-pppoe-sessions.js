/**
 * Cria tabela pppoe_sessions em cada schema de provedor ativo/trial.
 * Uso: cd apps/backend && node scripts/migrate-pppoe-sessions.js
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  return Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
}

const CREATE_TABLE = (schema) => `
  CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pppoe_sessions\` (
    \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    \`contract_id\` CHAR(36) NOT NULL,
    \`pppoe_username\` VARCHAR(100) NOT NULL,
    \`nas_id\` CHAR(36) NULL,
    \`ip_address\` VARCHAR(45) NULL,
    \`interface\` VARCHAR(100) NULL,
    \`service\` VARCHAR(100) NULL,
    \`profile\` VARCHAR(100) NULL,
    \`connected_at\` DATETIME NOT NULL,
    \`disconnected_at\` DATETIME NULL,
    \`duration_seconds\` INT UNSIGNED NULL,
    \`bytes_in\` BIGINT UNSIGNED NULL DEFAULT 0,
    \`bytes_out\` BIGINT UNSIGNED NULL DEFAULT 0,
    \`disconnect_reason\` VARCHAR(255) NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_contract_id\` (\`contract_id\`),
    KEY \`idx_pppoe_username\` (\`pppoe_username\`),
    KEY \`idx_connected_at\` (\`connected_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`;

async function run() {
  const env = loadEnv();
  const conn = await mysql.createConnection({
    host: env.DB_HOST || 'localhost',
    port: +(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME || 'provix_core',
  });

  const [providers] = await conn.query(
    "SELECT slug FROM providers WHERE status IN ('active', 'trial')",
  );

  for (const { slug } of providers) {
    const schema = `provix_isp_${slug}`;
    try {
      await conn.query(CREATE_TABLE(schema));
      console.log(`✅ ${schema} — OK`);
    } catch (err) {
      console.error(`❌ ${schema} — ERRO: ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration pppoe_sessions concluída!');
}

run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
