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
