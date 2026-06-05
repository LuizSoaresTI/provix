/**
 * Cria tabelas client_documents, client_notes e activity_logs em cada provedor.
 * Uso: cd apps/backend && node scripts/migrate-client-tabs.js
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  return Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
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
    "SELECT slug FROM providers WHERE status IN ('active', 'trial')",
  );

  for (const { slug } of providers) {
    const schema = `provix_isp_${slug}`;
    console.log(`Migrando: ${schema}`);

    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`client_documents\` (
          \`id\`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`client_id\`     CHAR(36) NOT NULL,
          \`contract_id\`   CHAR(36) NULL COMMENT 'Contrato vinculado (opcional)',
          \`filename\`      VARCHAR(255) NOT NULL COMMENT 'Nome original do arquivo',
          \`filepath\`      VARCHAR(500) NOT NULL COMMENT 'Caminho relativo no servidor',
          \`fileurl\`       VARCHAR(500) NOT NULL COMMENT 'URL publica para acesso',
          \`filetype\`      VARCHAR(50) NOT NULL COMMENT 'pdf, image/jpeg, image/png, etc',
          \`filesize\`      INT UNSIGNED NULL COMMENT 'Tamanho em bytes',
          \`description\`   TEXT NULL COMMENT 'Descricao do documento',
          \`uploaded_by\`   CHAR(36) NULL COMMENT 'FK isp_users.id',
          \`created_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_client_id\` (\`client_id\`),
          KEY \`idx_contract_id\` (\`contract_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`client_notes\` (
          \`id\`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`client_id\`     CHAR(36) NOT NULL,
          \`contract_id\`   CHAR(36) NULL COMMENT 'Contrato vinculado',
          \`note\`          TEXT NOT NULL COMMENT 'Texto da anotacao',
          \`created_by\`    CHAR(36) NULL COMMENT 'FK isp_users.id',
          \`created_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_client_id\` (\`client_id\`),
          KEY \`idx_contract_id\` (\`contract_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await conn.query(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`activity_logs\` (
          \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`client_id\`       CHAR(36) NULL,
          \`contract_id\`     CHAR(36) NULL,
          \`application\`     VARCHAR(100) NOT NULL DEFAULT 'provix'
                            COMMENT 'Nome da aplicacao que gerou o log',
          \`user_id\`         CHAR(36) NULL COMMENT 'FK isp_users.id — NULL se for sistema',
          \`user_name\`       VARCHAR(150) NULL COMMENT 'Nome snapshot do usuario',
          \`related_object\`  VARCHAR(255) NULL COMMENT 'Ex: Fatura #123, OS #141599',
          \`action\`          TEXT NOT NULL COMMENT 'Descricao do que foi feito',
          \`ip_address\`      VARCHAR(45) NULL,
          \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_client_id\` (\`client_id\`),
          KEY \`idx_contract_id\` (\`contract_id\`),
          KEY \`idx_created_at\` (\`created_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      console.log(`  OK: ${schema}`);
    } catch (err) {
      console.error(`  ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration client-tabs concluida!');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
