const VERSION = 'v001';
const SCRIPT_PATH = 'scripts/migrations/v001_schema_base.js';

async function ensureControlTables(conn) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`schema_migration_versions\` (
      \`version\`      VARCHAR(10) NOT NULL,
      \`description\`  VARCHAR(255) NOT NULL,
      \`script_path\`  VARCHAR(500) NOT NULL COMMENT 'Caminho do script de migration',
      \`status\`       ENUM('testing','released') NOT NULL DEFAULT 'testing',
      \`tested_at\`    DATETIME NULL COMMENT 'Quando foi confirmado testado no bflink',
      \`released_at\`  DATETIME NULL COMMENT 'Quando foi liberado para producao',
      \`released_by\`  VARCHAR(150) NULL COMMENT 'Super admin que liberou',
      \`created_at\`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`version\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`schema_migrations\` (
      \`id\`           INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`slug\`         VARCHAR(100) NOT NULL COMMENT 'Slug do provedor',
      \`version\`      VARCHAR(10) NOT NULL COMMENT 'Versao aplicada',
      \`applied_at\`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`status\`       ENUM('success','error') NOT NULL DEFAULT 'success',
      \`error_msg\`    TEXT NULL COMMENT 'Mensagem de erro se houver',
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_slug_version\` (\`slug\`, \`version\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function registerV001Version(conn) {
  await conn.query(
    `
    INSERT IGNORE INTO \`provix_core\`.\`schema_migration_versions\`
      (version, description, script_path, status, tested_at, released_at, released_by)
    VALUES (?, ?, ?, 'released', NOW(), NOW(), 'Sistema')
  `,
    [VERSION, 'Schema base completo — todos os modulos ate 10.1', SCRIPT_PATH],
  );
}

async function registerMigration(conn, slug, version, status, errorMsg = null) {
  await conn.query(
    `
    INSERT INTO \`provix_core\`.\`schema_migrations\` (slug, version, status, error_msg)
    VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      status = VALUES(status),
      error_msg = VALUES(error_msg),
      applied_at = NOW()
  `,
    [slug, version, status, errorMsg],
  );
}

module.exports = {
  VERSION,
  SCRIPT_PATH,
  ensureControlTables,
  registerV001Version,
  registerMigration,
};
