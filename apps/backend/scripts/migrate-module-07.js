/**
 * Adiciona coluna contract_template em service_plans (todos os provedores ativos/trial).
 * Uso: cd apps/backend && node scripts/migrate-module-07.js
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
      const [cols] = await conn.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'service_plans' AND COLUMN_NAME = 'contract_template'`,
        [schema],
      );
      if (cols.length > 0) {
        console.log(`[${slug}] contract_template ja existe`);
        continue;
      }
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`service_plans\`
          ADD COLUMN \`contract_template\` LONGTEXT NULL
          COMMENT 'HTML do modelo de contrato com variaveis dinamicas'
      `);
      console.log(`[${slug}] contract_template OK`);
    } catch (err) {
      console.error(`[${slug}] ERRO:`, err.message);
    }
  }

  await conn.end();
  console.log('Migration modulo-07 concluida!');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
