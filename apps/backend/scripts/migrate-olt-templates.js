/**
 * Cria tabela olt_templates e coluna template_id em contract_onus.
 * Uso: cd apps/backend && node scripts/migrate-olt-templates.js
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
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_templates\` (
      \`id\`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`olt_id\`           INT UNSIGNED NOT NULL,
      \`name\`             VARCHAR(100) NOT NULL,
      \`script_provision\` TEXT NOT NULL,
      \`script_remove\`    TEXT NULL,
      \`active\`           TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_olt_id\` (\`olt_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'contract_onus' AND COLUMN_NAME = 'template_id'`,
    [schema],
  );
  if (!cols.length) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`contract_onus\`
      ADD COLUMN \`template_id\` INT UNSIGNED NULL COMMENT 'Template usado no provisionamento' AFTER \`olt_id\`
    `);
  }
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
  console.log('Migration olt-templates concluida!');
}

run().catch(console.error);
