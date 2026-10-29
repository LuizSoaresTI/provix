/**
 * Provix — Migration v076
 * messaging_alert_rules.attach_boleto
 *
 * USO:
 *   node scripts/migrations/v076_messaging_alert_attach_boleto.js --slug=bflink
 *   node scripts/migrations/v076_messaging_alert_attach_boleto.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v076',
  description: 'messaging_alert_rules.attach_boleto',
  scriptPath: 'scripts/migrations/v076_messaging_alert_attach_boleto.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'messaging_alert_rules',
      'attach_boleto',
      'TINYINT(1) NOT NULL DEFAULT 0',
      { exec, after: 'pop_ids' },
    );
  },
});
