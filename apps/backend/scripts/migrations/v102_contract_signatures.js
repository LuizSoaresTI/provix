/**
 * Provix — Migration v102
 * Assinatura eletronica do contrato: link publico, foto do cliente
 * com a identidade e conferencia do atendente.
 *
 * USO:
 *   node scripts/migrations/v102_contract_signatures.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v102';
const DESCRIPTION = 'Assinatura eletronica do contrato por foto com documento';
const SCRIPT_PATH = 'scripts/migrations/v102_contract_signatures.js';

function tableSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`contract_signatures\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`token\` CHAR(64) NOT NULL,
      \`status\` ENUM('pending','submitted','signed','rejected') NOT NULL DEFAULT 'pending',
      \`include_comodato\` TINYINT(1) NOT NULL DEFAULT 0,
      \`channel\` ENUM('whatsapp','email') NULL,
      \`destination\` VARCHAR(180) NULL,
      \`photo_key\` VARCHAR(255) NULL,
      \`photo_sha256\` CHAR(64) NULL,
      \`photo_mime\` VARCHAR(40) NULL,
      \`photo_bytes\` INT UNSIGNED NULL,
      \`document_photo_key\` VARCHAR(255) NULL,
      \`document_photo_sha256\` CHAR(64) NULL,
      \`document_photo_mime\` VARCHAR(40) NULL,
      \`document_photo_bytes\` INT UNSIGNED NULL,
      \`signer_ip\` VARCHAR(80) NULL,
      \`signer_user_agent\` VARCHAR(400) NULL,
      \`signer_latitude\` DECIMAL(10,7) NULL,
      \`signer_longitude\` DECIMAL(10,7) NULL,
      \`signer_accuracy_m\` INT UNSIGNED NULL,
      \`signature_image_key\` VARCHAR(255) NULL,
      \`signature_image_sha256\` CHAR(64) NULL,
      \`signature_image_mime\` VARCHAR(40) NULL,
      \`signature_image_bytes\` INT UNSIGNED NULL,
      \`sent_at\` DATETIME NULL,
      \`submitted_at\` DATETIME NULL,
      \`reviewed_by\` INT UNSIGNED NULL,
      \`reviewed_at\` DATETIME NULL,
      \`rejection_reason\` VARCHAR(300) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_contract_signatures_token\` (\`token\`),
      KEY \`idx_contract_signatures_contract\` (\`contract_id\`, \`deleted_at\`, \`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await createTableIfMissing(conn, schema, 'contract_signatures', tableSql(schema), { exec });
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
