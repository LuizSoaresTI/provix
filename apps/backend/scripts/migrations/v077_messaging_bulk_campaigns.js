/**
 * Provix — Migration v077
 * messaging_bulk_campaigns e messaging_bulk_recipients.
 *
 * USO:
 *   node scripts/migrations/v077_messaging_bulk_campaigns.js --slug=bflink
 *   node scripts/migrations/v077_messaging_bulk_campaigns.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing } = require('./lib/ddl-helpers');

function campaignsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`messaging_bulk_campaigns\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`messaging_config_id\` INT UNSIGNED NOT NULL,
      \`description\` VARCHAR(150) NOT NULL,
      \`message_template\` TEXT NOT NULL,
      \`contract_statuses\` VARCHAR(100) NOT NULL DEFAULT 'active',
      \`pop_ids\` TEXT DEFAULT NULL,
      \`status\` ENUM('draft','queued','processing','completed','cancelled') NOT NULL DEFAULT 'draft',
      \`total_recipients\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`sent_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`failed_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`skipped_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`created_by_id\` INT UNSIGNED DEFAULT NULL,
      \`created_by_name\` VARCHAR(150) DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`started_at\` DATETIME DEFAULT NULL,
      \`completed_at\` DATETIME DEFAULT NULL,
      \`cancelled_at\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mbc_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function recipientsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`messaging_bulk_recipients\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`campaign_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`destination\` VARCHAR(20) NOT NULL,
      \`client_name\` VARCHAR(150) NOT NULL,
      \`status\` ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
      \`skip_reason\` VARCHAR(100) DEFAULT NULL,
      \`messaging_log_id\` INT UNSIGNED DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`processed_at\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mbr_campaign\` (\`campaign_id\`),
      KEY \`idx_mbr_status\` (\`status\`),
      CONSTRAINT \`fk_mbr_campaign\` FOREIGN KEY (\`campaign_id\`)
        REFERENCES \`${schema}\`.\`messaging_bulk_campaigns\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

runIspMigration({
  version: 'v077',
  description: 'envio em lote — campanhas e destinatarios',
  scriptPath: 'scripts/migrations/v077_messaging_bulk_campaigns.js',
  async apply({ conn, schema, exec }) {
    await createTableIfMissing(conn, schema, 'messaging_bulk_campaigns', campaignsSql(schema), { exec });
    await createTableIfMissing(conn, schema, 'messaging_bulk_recipients', recipientsSql(schema), { exec });
  },
});
