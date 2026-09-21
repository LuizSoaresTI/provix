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

  const [providers] = await conn.query("SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')");

  for (const provider of providers) {
    const slug = provider.slug;
    const schema = `provix_isp_${slug}`;
    console.log(`→ Migrando schema: ${schema}`);

    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`gateway_configs\` (
          \`id\`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`gateway\`       ENUM('efi', 'asaas') NOT NULL,
          \`sandbox\`       TINYINT(1) NOT NULL DEFAULT 1,
          \`client_id\`     VARCHAR(255) NOT NULL,
          \`client_secret\` VARCHAR(255) NOT NULL,
          \`pix_cert_path\` VARCHAR(500) NULL,
          \`pix_key\`       VARCHAR(255) NULL,
          \`active\`        TINYINT(1) NOT NULL DEFAULT 1,
          \`created_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_gateway\` (\`gateway\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      const alterQueries = [
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`gateway\` ENUM('efi','asaas') NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`gateway_charge_id\` VARCHAR(100) NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`payment_method\` ENUM('pix','boleto') NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`pix_qrcode\` TEXT NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`pix_qrcode_image\` TEXT NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`boleto_barcode\` VARCHAR(255) NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`boleto_link\` VARCHAR(500) NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`boleto_pdf\` VARCHAR(500) NULL`,
        `ALTER TABLE \`${schema}\`.\`invoices\` ADD COLUMN IF NOT EXISTS \`gateway_paid_at\` DATETIME NULL`,
      ];

      for (const q of alterQueries) {
        await conn.query(q);
      }

      console.log(`  ✅ ${schema} — OK`);
    } catch (err) {
      console.error(`  ❌ ${schema} — ERRO: ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigração concluída!');
}

run().catch(console.error);
