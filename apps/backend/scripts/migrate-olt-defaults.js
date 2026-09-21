/**
 * Adiciona default_vlan, default_lineprofile e default_srvprofile na tabela olts.
 * Uso: cd apps/backend && node scripts/migrate-olt-defaults.js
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
    ALTER TABLE \`${schema}\`.\`olts\`
      ADD COLUMN IF NOT EXISTS \`default_vlan\`
        SMALLINT UNSIGNED NULL
        COMMENT 'VLAN padrao usada no provisionamento',
      ADD COLUMN IF NOT EXISTS \`default_lineprofile\`
        VARCHAR(50) NULL
        COMMENT 'Line Profile padrao usado no provisionamento',
      ADD COLUMN IF NOT EXISTS \`default_srvprofile\`
        VARCHAR(50) NULL
        COMMENT 'Srv Profile padrao usado no provisionamento'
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
  console.log('Migration olt-defaults concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
