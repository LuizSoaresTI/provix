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
        ALTER TABLE \`${schema}\`.\`gateway_configs\`
          ADD COLUMN IF NOT EXISTS \`auto_boleto\`
            TINYINT(1) NOT NULL DEFAULT 0
            COMMENT 'Gerar boleto automaticamente ao ativar contrato',
          ADD COLUMN IF NOT EXISTS \`auto_boleto_months\`
            TINYINT UNSIGNED NOT NULL DEFAULT 6
            COMMENT 'Quantidade de meses do carne (6 ou 12)',
          ADD COLUMN IF NOT EXISTS \`block_days_after_due\`
            TINYINT UNSIGNED NOT NULL DEFAULT 1
            COMMENT 'Dias de tolerancia apos vencimento antes de bloquear'
      `);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration 9.3 concluida!');
}

run().catch(console.error);
