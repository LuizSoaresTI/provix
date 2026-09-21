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
          MODIFY COLUMN \`gateway\` ENUM('efi','asaas','internal') NULL
      `);
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`internal_billing_config\` (
          \`id\`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`pix_key\`        VARCHAR(255) NOT NULL COMMENT 'Chave PIX do provedor',
          \`pix_key_type\`   ENUM('cpf','cnpj','email','phone','evp') NOT NULL,
          \`merchant_name\`  VARCHAR(25) NOT NULL COMMENT 'Max 25 chars — padrao EMV',
          \`merchant_city\`  VARCHAR(15) NOT NULL COMMENT 'Max 15 chars — padrao EMV',
          \`active\`         TINYINT(1) NOT NULL DEFAULT 1,
          \`created_at\`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration 9.4 concluida!');
}

run().catch(console.error);
