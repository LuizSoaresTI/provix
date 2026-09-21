/**
 * Cria tabelas olts e contract_onus em cada provedor ativo/trial.
 * Uso: cd apps/backend && node scripts/migrate-module-olt.js
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  const env = Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
  if (!env.DB_PASS) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  return env;
}

async function applySchema(conn, schema) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olts\` (
      \`id\`                INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\`              VARCHAR(100) NOT NULL,
      \`model\`             VARCHAR(100) NULL,
      \`ip_address\`        VARCHAR(45) NOT NULL,
      \`ssh_port\`          SMALLINT UNSIGNED NOT NULL DEFAULT 22,
      \`username\`          VARCHAR(100) NOT NULL,
      \`password\`          VARCHAR(255) NOT NULL,
      \`enable_password\`   VARCHAR(255) NULL,
      \`template_provision\` TEXT NULL,
      \`template_remove\`   TEXT NULL,
      \`template_status\`   TEXT NULL,
      \`active\`            TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contract_onus\` (
      \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\`     CHAR(36) NOT NULL,
      \`olt_id\`          INT UNSIGNED NOT NULL,
      \`serial_number\`   VARCHAR(50) NOT NULL,
      \`slot\`            TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`port\`            TINYINT UNSIGNED NOT NULL,
      \`ont_id\`          SMALLINT UNSIGNED NULL,
      \`lineprofile\`     VARCHAR(50) NULL,
      \`srvprofile\`      VARCHAR(50) NULL,
      \`vlan\`            SMALLINT UNSIGNED NULL,
      \`descricao\`       VARCHAR(255) NULL,
      \`status\`          ENUM('pending','provisioned','removed','error') NOT NULL DEFAULT 'pending',
      \`last_signal\`     DECIMAL(6,2) NULL,
      \`last_check\`      DATETIME NULL,
      \`provision_log\`   TEXT NULL,
      \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_serial\` (\`serial_number\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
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
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );

  for (const p of providers) {
    const schema = `provix_isp_${p.slug}`;
    try {
      await applySchema(conn, schema);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration OLT concluida!');
}

run().catch(console.error);
