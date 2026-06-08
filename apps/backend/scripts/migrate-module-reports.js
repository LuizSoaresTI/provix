/**
 * Cria tabelas pppoe_auth_logs e saved_reports em cada provedor.
 * Uso: cd apps/backend && node scripts/migrate-module-reports.js
 */
const { getConnection } = require('./migrations/lib/connection');

async function run() {
  const conn = await getConnection();
  const [providers] = await conn.query(
    "SELECT slug FROM providers WHERE status IN ('active', 'trial')",
  );

  for (const { slug } of providers) {
    const schema = `provix_isp_${slug}`;
    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pppoe_auth_logs\` (
          \`id\`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`nas_id\`           INT UNSIGNED NULL,
          \`nas_name\`         VARCHAR(100) NULL,
          \`username\`         VARCHAR(100) NOT NULL,
          \`client_name\`      VARCHAR(150) NULL,
          \`event_type\`       ENUM('login','logout','failed') NOT NULL,
          \`ip_address\`       VARCHAR(45) NULL,
          \`caller_id\`        VARCHAR(50) NULL,
          \`failure_reason\`   VARCHAR(255) NULL,
          \`session_id\`       VARCHAR(100) NULL,
          \`duration_seconds\` INT UNSIGNED NULL,
          \`bytes_in\`         BIGINT UNSIGNED NULL DEFAULT 0,
          \`bytes_out\`        BIGINT UNSIGNED NULL DEFAULT 0,
          \`event_at\`         DATETIME NOT NULL,
          \`created_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_username\` (\`username\`),
          KEY \`idx_event_at\` (\`event_at\`),
          KEY \`idx_nas_id\` (\`nas_id\`),
          KEY \`idx_event_type\` (\`event_type\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`saved_reports\` (
          \`id\`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`type\`          VARCHAR(100) NOT NULL,
          \`title\`         VARCHAR(255) NOT NULL,
          \`filters\`       JSON NOT NULL,
          \`total_records\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`generated_by\`  INT UNSIGNED NULL,
          \`generated_at\`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_type\` (\`type\`),
          KEY \`idx_generated_at\` (\`generated_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      console.log(`OK: ${schema}`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration reports concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
