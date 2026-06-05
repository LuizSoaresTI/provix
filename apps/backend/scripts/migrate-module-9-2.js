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
        ALTER TABLE \`${schema}\`.\`clients\`
          ADD COLUMN IF NOT EXISTS \`asaas_customer_id\`
          VARCHAR(50) NULL COMMENT 'ID do cliente no Asaas'
      `);
      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration 9.2 concluida!');
}

run().catch(console.error);
