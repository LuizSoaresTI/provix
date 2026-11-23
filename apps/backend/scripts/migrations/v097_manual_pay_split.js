/**
 * Provix — Migration v097
 * Baixa manual fracionada: partes do pagamento e duas entradas no caixa.
 *
 * USO:
 *   node scripts/migrations/v097_manual_pay_split.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing, indexExists } = require('./lib/ddl-helpers');

const VERSION = 'v097';
const DESCRIPTION = 'Baixa manual fracionada — partes do pagamento';
const SCRIPT_PATH = 'scripts/migrations/v097_manual_pay_split.js';

function partsSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`invoice_manual_payment_parts\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`invoice_id\` INT UNSIGNED NOT NULL,
      \`payment_method\` VARCHAR(50) NOT NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_invoice_manual_payment_parts\` (\`invoice_id\`, \`payment_method\`),
      KEY \`idx_invoice_manual_payment_parts_invoice\` (\`invoice_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await createTableIfMissing(
        conn,
        schema,
        'invoice_manual_payment_parts',
        partsSql(schema),
        { exec },
      );

      const oldIndex = 'uq_fin_user_cashbox_entries_invoice';
      const newIndex = 'uq_fin_user_cashbox_entries_invoice_method';
      if (await indexExists(conn, schema, 'fin_user_cashbox_entries', oldIndex)) {
        await exec(
          `ALTER TABLE \`${schema}\`.\`fin_user_cashbox_entries\` DROP INDEX \`${oldIndex}\``,
        );
      }
      if (!(await indexExists(conn, schema, 'fin_user_cashbox_entries', newIndex))) {
        await exec(
          `ALTER TABLE \`${schema}\`.\`fin_user_cashbox_entries\` ADD UNIQUE INDEX \`${newIndex}\` (\`invoice_id\`, \`payment_method\`)`,
        );
      }
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
