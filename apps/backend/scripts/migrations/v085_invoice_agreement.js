/**
 * Provix — Migration v085
 * invoices.agreement_at, agreement_invoice_id e o indice da data.
 * Cada ALTER e separado para o que falta.
 *
 * USO:
 *   node scripts/migrations/v085_invoice_agreement.js --slug=bflink
 *   node scripts/migrations/v085_invoice_agreement.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, addIndexIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v085',
  description: 'Titulo de acordo — agreement_at e agreement_invoice_id',
  scriptPath: 'scripts/migrations/v085_invoice_agreement.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'invoices',
      'agreement_at',
      "DATETIME NULL COMMENT 'Data em que o titulo de acordo foi gerado'",
      { exec, algorithm: 'INSTANT' },
    );
    await addColumnIfMissing(
      conn,
      schema,
      'invoices',
      'agreement_invoice_id',
      "INT UNSIGNED NULL COMMENT 'Titulo de acordo que substituiu este titulo'",
      { exec, algorithm: 'INSTANT' },
    );
    await addIndexIfMissing(
      conn,
      schema,
      'invoices',
      'idx_invoices_agreement_at',
      '`agreement_at`',
      { exec, algorithm: 'INPLACE', lock: 'NONE' },
    );
  },
});
