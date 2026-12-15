/**
 * Provix — Migration v106
 * Certificado A1 da assinatura eletronica, quem enviou o link e avisos do painel.
 *
 * USO:
 *   node scripts/migrations/v106_signature_a1.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, createTableIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v106';
const DESCRIPTION = 'Assinatura eletronica — certificado A1 e avisos';
const SCRIPT_PATH = 'scripts/migrations/v106_signature_a1.js';

function notificationsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`signature_notifications\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`kind\` ENUM('submitted','confirmed') NOT NULL,
      \`message\` VARCHAR(400) NOT NULL,
      \`read_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_signature_notifications_user\` (\`user_id\`, \`read_at\`, \`deleted_at\`, \`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(conn, schema, 'company_settings', 'signature_module_enabled', 'TINYINT(1) NOT NULL DEFAULT 0', { exec });
      await addColumnIfMissing(conn, schema, 'company_settings', 'signature_cert_path', 'VARCHAR(255) NULL', { exec });
      await addColumnIfMissing(conn, schema, 'company_settings', 'signature_cert_password', 'TEXT NULL', { exec });
      await addColumnIfMissing(conn, schema, 'company_settings', 'signature_cert_subject', 'VARCHAR(255) NULL', { exec });
      await addColumnIfMissing(conn, schema, 'company_settings', 'signature_cert_not_after', 'DATETIME NULL', { exec });
      await addColumnIfMissing(conn, schema, 'contract_signatures', 'sent_by', 'INT UNSIGNED NULL', { exec, after: 'destination' });
      await createTableIfMissing(conn, schema, 'signature_notifications', notificationsSql(schema), { exec });
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
