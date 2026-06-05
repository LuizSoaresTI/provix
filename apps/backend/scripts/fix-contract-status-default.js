/**
 * Ajusta ENUM e DEFAULT de contracts.status para novos contratos nascerem inactive.
 * Uso: cd apps/backend && node scripts/fix-contract-status-default.js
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
    multipleStatements: true,
  });

  const [providers] = await conn.query(
    "SELECT slug FROM providers WHERE status IN ('active', 'trial')",
  );

  for (const { slug } of providers) {
    const schema = `provix_isp_${slug}`;
    try {
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`contracts\`
          MODIFY COLUMN \`status\`
          ENUM('inactive','active','suspended','cancelled')
          NOT NULL DEFAULT 'inactive'
      `);
      console.log(`✅ ${schema} corrigido`);
    } catch (e) {
      console.error(`❌ ${schema}:`, e.message);
    }
  }

  await conn.end();
}

run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
