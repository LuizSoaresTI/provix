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
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );

  for (const p of providers) {
    const schema = `provix_isp_${p.slug}`;
    try {
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`invoices\`
          ADD COLUMN IF NOT EXISTS \`paid_by\`
            VARCHAR(150) NULL COMMENT 'Nome de quem realizou a baixa',
          ADD COLUMN IF NOT EXISTS \`paid_by_id\`
            CHAR(36) NULL COMMENT 'UUID do usuario que realizou a baixa'
      `);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration invoice-paid-by concluida!');
}

run().catch(console.error);
