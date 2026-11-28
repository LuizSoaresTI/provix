/**
 * Provix — Migration v099
 * Pre-cadastro do cliente. A ficha fica pendente ate o atendente aprovar.
 * Aprovar cria o cliente e o contrato. No srv-dev esta tabela nasceu como
 * v098; em producao v098 ja e a coluna clients.rg.
 *
 * USO:
 *   node scripts/migrations/v099_client_pre_registrations.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v099';
const DESCRIPTION = 'Pre-cadastro de cliente com plano, vencimento e senha da central';
const SCRIPT_PATH = 'scripts/migrations/v099_client_pre_registrations.js';

function tableSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`client_pre_registrations\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`cpf_cnpj\` VARCHAR(18) NOT NULL,
      \`person_type\` ENUM('pf','pj','uso_proprio') NULL,
      \`rg\` VARCHAR(30) NULL,
      \`inscricao_estadual\` VARCHAR(20) NULL,
      \`email\` VARCHAR(180) NULL,
      \`phone\` VARCHAR(20) NULL,
      \`whatsapp\` VARCHAR(20) NULL,
      \`birth_date\` DATE NULL,
      \`address_street\` VARCHAR(200) NULL,
      \`address_number\` VARCHAR(20) NULL,
      \`address_complement\` VARCHAR(100) NULL,
      \`address_neighborhood\` VARCHAR(100) NULL,
      \`address_city\` VARCHAR(100) NULL,
      \`address_state\` CHAR(2) NULL,
      \`address_ibge_code\` VARCHAR(7) NULL,
      \`address_zone\` ENUM('urbana','rural') NULL,
      \`address_zip\` VARCHAR(9) NULL,
      \`service_plan_id\` INT UNSIGNED NULL,
      \`due_day\` TINYINT UNSIGNED NULL,
      \`payment_method\` ENUM('boleto','carne') NOT NULL DEFAULT 'carne',
      \`portal_password\` VARCHAR(6) NULL,
      \`status\` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      \`rejection_reason\` VARCHAR(500) NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`reviewed_by\` INT UNSIGNED NULL,
      \`reviewed_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_client_pre_registrations_status\` (\`status\`),
      KEY \`idx_client_pre_registrations_cpf\` (\`cpf_cnpj\`),
      KEY \`idx_client_pre_registrations_client\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await createTableIfMissing(conn, schema, 'client_pre_registrations', tableSql(schema), { exec });
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
