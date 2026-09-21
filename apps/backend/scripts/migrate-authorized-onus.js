/**
 * Cria tabela authorized_onus em cada schema de provedor ativo/trial.
 * Uso: cd apps/backend && node scripts/migrate-authorized-onus.js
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
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`authorized_onus\` (
      \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`olt_id\`          INT UNSIGNED NOT NULL COMMENT 'FK olts.id',
      \`contract_id\`     INT UNSIGNED NULL COMMENT 'FK contracts.id',
      \`sn_onu\`          VARCHAR(50) NOT NULL COMMENT 'Serial Number da ONU',
      \`vlan\`            SMALLINT UNSIGNED NULL,
      \`slot\`            TINYINT UNSIGNED NULL,
      \`port\`            TINYINT UNSIGNED NULL,
      \`ont_id\`          SMALLINT UNSIGNED NULL,
      \`lineprofile\`     VARCHAR(50) NULL,
      \`srvprofile\`      VARCHAR(50) NULL,
      \`template_id\`     INT UNSIGNED NULL COMMENT 'FK olt_templates.id',
      \`template_name\`   VARCHAR(100) NULL COMMENT 'Nome snapshot do template usado',
      \`provisioned_at\`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`status\`          ENUM('active','removed') NOT NULL DEFAULT 'active',
      \`removed_at\`      DATETIME NULL,
      \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_olt_id\` (\`olt_id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_sn_onu\` (\`sn_onu\`)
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
  console.log('Migration authorized-onus concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
