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
