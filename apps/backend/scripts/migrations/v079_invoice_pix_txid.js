/**
 * Provix — Migration v079
 * invoices.pix_txid
 *
 * USO:
 *   node scripts/migrations/v079_invoice_pix_txid.js --slug=superget
 *   node scripts/migrations/v079_invoice_pix_txid.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v079',
  description: 'invoices.pix_txid — txid PIX imediato',
  scriptPath: 'scripts/migrations/v079_invoice_pix_txid.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'invoices',
      'pix_txid',
      "VARCHAR(80) NULL COMMENT 'txid PIX imediato Efí quando o QR do boleto expirou'",
      { exec, after: 'pix_qrcode_image', algorithm: 'INSTANT' },
    );
  },
});
