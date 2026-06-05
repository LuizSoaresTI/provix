const mysql = require('mysql2/promise');

async function run() {
  const conn = await mysql.createConnection({
    host: 'localhost',
    user: 'provix',
    password: 'Pr0v1x2026SecureDB',
    database: 'provix_core',
    multipleStatements: true,
  });

  const [providers] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );

  for (const p of providers) {
    const schema = `provix_isp_${p.slug}`;
    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`company_settings\` (
          \`id\`                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`logo_url\`              VARCHAR(500) NULL,
          \`logo_print_url\`        VARCHAR(500) NULL,
          \`boleto_footer_message\` TEXT NULL,
          \`boleto_address\`        VARCHAR(255) NULL,
          \`os_default_note\`       TEXT NULL,
          \`updated_at\`            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`service_plans\`
          ADD COLUMN IF NOT EXISTS \`early_payment_discount\`
            DECIMAL(10,2) NULL COMMENT 'Desconto em R$ se pagar ate o vencimento'
      `);
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`internal_billing_config\`
          ADD COLUMN IF NOT EXISTS \`fine_percent\`
            DECIMAL(5,2) NOT NULL DEFAULT 2.00 COMMENT 'Multa apos vencimento (%)',
          ADD COLUMN IF NOT EXISTS \`daily_interest_percent\`
            DECIMAL(6,3) NOT NULL DEFAULT 0.033 COMMENT 'Juros ao dia apos vencimento (%)'
      `);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration 10.1 concluida!');
}

run().catch(console.error);
