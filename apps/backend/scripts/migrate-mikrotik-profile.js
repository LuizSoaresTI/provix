/**
 * Adiciona coluna mikrotik_profile em service_plans (todos os provedores ativos/trial).
 * Uso: cd apps/backend && node scripts/migrate-mikrotik-profile.js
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
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'service_plans' AND COLUMN_NAME = 'mikrotik_profile'`,
        [schema],
      );
      if (cols.length > 0) {
        console.log(`[${slug}] mikrotik_profile já existe`);
        continue;
      }
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`service_plans\`
          ADD COLUMN \`mikrotik_profile\` VARCHAR(100) NULL
          COMMENT 'Nome do profile PPPoE no Mikrotik correspondente a este plano'
      `);
      console.log(`[${slug}] coluna mikrotik_profile adicionada`);
    } catch (err) {
      console.error(`[${slug}] erro:`, err.message);
    }
  }

  await conn.end();
  console.log('Migration concluída.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
