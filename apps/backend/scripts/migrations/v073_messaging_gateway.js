/**
 * Provix — Migration v073
 * messaging_configs, messaging_alert_rules, messaging_logs e contracts.messaging_disabled.
 *
 * USO:
 *   node scripts/migrations/v073_messaging_gateway.js --slug=bflink
 *   node scripts/migrations/v073_messaging_gateway.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, createTableIfMissing } = require('./lib/ddl-helpers');

function configsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`messaging_configs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`channel\` ENUM('sms') NOT NULL DEFAULT 'sms',
      \`driver\` VARCHAR(50) NOT NULL,
      \`apelido\` VARCHAR(100) DEFAULT NULL,
      \`config\` TEXT NOT NULL COMMENT 'JSON com parametros do driver',
      \`interval_seconds\` SMALLINT UNSIGNED NOT NULL DEFAULT 5,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_default_fallback\` TINYINT(1) NOT NULL DEFAULT 0,
      \`purpose_billing\` TINYINT(1) NOT NULL DEFAULT 1,
      \`purpose_occurrence\` TINYINT(1) NOT NULL DEFAULT 0,
      \`purpose_password_recovery\` TINYINT(1) NOT NULL DEFAULT 0,
      \`normalize_message\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_msgcfg_active\` (\`active\`),
      KEY \`idx_msgcfg_purpose_billing\` (\`purpose_billing\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function rulesSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`messaging_alert_rules\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`messaging_config_id\` INT UNSIGNED NOT NULL,
      \`description\` VARCHAR(150) NOT NULL,
      \`days_offset\` SMALLINT NOT NULL,
      \`message_template\` TEXT NOT NULL,
      \`contract_statuses\` VARCHAR(100) NOT NULL DEFAULT 'active',
      \`weekdays\` VARCHAR(20) DEFAULT NULL,
      \`pop_ids\` TEXT DEFAULT NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mar_config\` (\`messaging_config_id\`),
      KEY \`idx_mar_active\` (\`active\`),
      CONSTRAINT \`fk_mar_config\` FOREIGN KEY (\`messaging_config_id\`)
        REFERENCES \`${schema}\`.\`messaging_configs\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function logsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`messaging_logs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`messaging_config_id\` INT UNSIGNED DEFAULT NULL,
      \`purpose\` VARCHAR(30) NOT NULL,
      \`contract_id\` INT UNSIGNED DEFAULT NULL,
      \`invoice_id\` INT UNSIGNED DEFAULT NULL,
      \`client_id\` INT UNSIGNED DEFAULT NULL,
      \`destination\` VARCHAR(20) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`status\` ENUM('queued','sent','failed') NOT NULL DEFAULT 'queued',
      \`provider_response\` TEXT DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mlog_config\` (\`messaging_config_id\`),
      KEY \`idx_mlog_contract\` (\`contract_id\`),
      KEY \`idx_mlog_created\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

runIspMigration({
  version: 'v073',
  description: 'Gateway de mensageria — configs, regras, logs e opt-out',
  scriptPath: 'scripts/migrations/v073_messaging_gateway.js',
  async apply({ conn, schema, exec }) {
    await createTableIfMissing(conn, schema, 'messaging_configs', configsSql(schema), { exec });
    await createTableIfMissing(conn, schema, 'messaging_alert_rules', rulesSql(schema), { exec });
    await createTableIfMissing(conn, schema, 'messaging_logs', logsSql(schema), { exec });
    await addColumnIfMissing(
      conn,
      schema,
      'contracts',
      'messaging_disabled',
      "TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Se 1, contrato nao recebe mensagens automaticas'",
      { exec, after: 'skip_auto_billing' },
    );
  },
});
