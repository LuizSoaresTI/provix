/**
 * Cria tabelas occurrences e occurrence_service_orders em cada provedor.
 * Uso: cd apps/backend && node scripts/migrate-occurrences.js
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
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`occurrences\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`contract_id\` CHAR(36) NOT NULL,
          \`number\` VARCHAR(20) NOT NULL,
          \`type\` ENUM('remote','presential') NOT NULL DEFAULT 'remote',
          \`title\` VARCHAR(255) NOT NULL,
          \`description\` TEXT NOT NULL,
          \`status\` ENUM('open','in_progress','closed') NOT NULL DEFAULT 'open',
          \`opened_by\` CHAR(36) NULL,
          \`opened_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`closed_at\` DATETIME NULL,
          \`closed_by\` CHAR(36) NULL,
          \`resolution\` TEXT NULL,
          \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_number\` (\`number\`),
          KEY \`idx_contract_id\` (\`contract_id\`),
          KEY \`idx_status\` (\`status\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`occurrence_service_orders\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`occurrence_id\` INT UNSIGNED NOT NULL,
          \`contract_id\` CHAR(36) NOT NULL,
          \`number\` VARCHAR(20) NOT NULL,
          \`reason\` VARCHAR(255) NOT NULL,
          \`complaint\` TEXT NULL,
          \`technician_id\` CHAR(36) NULL,
          \`scheduled_at\` DATETIME NULL,
          \`vehicle\` VARCHAR(100) NULL,
          \`vehicle_km\` VARCHAR(20) NULL,
          \`entry_time\` TIME NULL,
          \`exit_time\` TIME NULL,
          \`tech_observation\` TEXT NULL,
          \`client_observation\` TEXT NULL,
          \`services_done\` JSON NULL,
          \`equipment\` JSON NULL,
          \`status\` ENUM('open','in_progress','closed') NOT NULL DEFAULT 'open',
          \`opened_by\` CHAR(36) NULL,
          \`closed_at\` DATETIME NULL,
          \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_number\` (\`number\`),
          KEY \`idx_occurrence_id\` (\`occurrence_id\`),
          KEY \`idx_contract_id\` (\`contract_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      console.log(`[${slug}] occurrences + occurrence_service_orders OK`);
    } catch (err) {
      console.error(`[${slug}] ERRO:`, err.message);
    }
  }

  await conn.end();
  console.log('Migration occurrences concluída.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
