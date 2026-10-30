/**
 * Provix — Migration v089
 * Referencia do arquivo da fatura no storage. Sem indice: nenhum fluxo
 * consulta estas colunas nesta versao, e ADD INDEX com ALGORITHM=INSTANT
 * nao e aceito em invoices.
 *
 * USO:
 *   node scripts/migrations/v089_invoice_storage.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v089';
const DESCRIPTION = 'Referencia do arquivo da fatura no storage';
const SCRIPT_PATH = 'scripts/migrations/v089_invoice_storage.js';

const COLUMNS = [
  ['storage_key', 'VARCHAR(255) NULL'],
  ['storage_sha256', 'CHAR(64) NULL'],
  ['storage_size_bytes', 'INT UNSIGNED NULL'],
  ['storage_content_type', 'VARCHAR(100) NULL'],
  ['storage_uploaded_at', 'DATETIME NULL'],
];

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      for (const [column, definition] of COLUMNS) {
        await addColumnIfMissing(conn, schema, 'invoices', column, definition, {
          exec,
          algorithm: 'INSTANT',
        });
      }
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
