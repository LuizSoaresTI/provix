/**
 * Provix — Migration v092
 * Colunas de reprocessamento no log de webhook. Lytex e Efi seguem
 * gravando nas colunas antigas; as novas tem default.
 *
 * USO:
 *   node scripts/migrations/v092_sicredi_webhook_logs.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, addIndexIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v092';
const DESCRIPTION = 'Log de webhook Sicredi: tentativas, erro e referencia';
const SCRIPT_PATH = 'scripts/migrations/v092_sicredi_webhook_logs.js';

const COLUMNS = [
  ['attempts', 'TINYINT UNSIGNED NOT NULL DEFAULT 0'],
  ['last_error', 'VARCHAR(500) NULL'],
  ['processed_at', 'DATETIME NULL'],
  ['event_ref', 'VARCHAR(100) NULL'],
];

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      for (const [column, definition] of COLUMNS) {
        await addColumnIfMissing(conn, schema, 'gateway_webhook_logs', column, definition, {
          exec,
          algorithm: 'INSTANT',
        });
      }
      await addIndexIfMissing(
        conn,
        schema,
        'gateway_webhook_logs',
        'idx_gwl_gateway_processed_created',
        '`gateway`, `processed`, `created_at`',
        { exec },
      );
      await addIndexIfMissing(
        conn,
        schema,
        'gateway_webhook_logs',
        'idx_gwl_event_ref',
        '`gateway`, `event_ref`',
        { exec },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
