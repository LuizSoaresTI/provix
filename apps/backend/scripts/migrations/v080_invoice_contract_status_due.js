/**
 * Provix — Migration v080
 * Indice invoices (contract_id, status, due_date).
 *
 * USO:
 *   node scripts/migrations/v080_invoice_contract_status_due.js --slug=superget
 *   node scripts/migrations/v080_invoice_contract_status_due.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addIndexIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v080',
  description: 'indice invoices (contract_id, status, due_date)',
  scriptPath: 'scripts/migrations/v080_invoice_contract_status_due.js',
  async apply({ conn, schema, exec }) {
    await addIndexIfMissing(
      conn,
      schema,
      'invoices',
      'idx_invoices_contract_status_due',
      '`contract_id`, `status`, `due_date`',
      { exec, algorithm: 'INPLACE', lock: 'NONE' },
    );
  },
});
