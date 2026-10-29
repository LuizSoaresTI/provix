/**
 * Provix — Migration v074
 * messaging_logs.alert_rule_id e idx_mlog_alert_rule.
 *
 * USO:
 *   node scripts/migrations/v074_messaging_alert_rule_id.js --slug=bflink
 *   node scripts/migrations/v074_messaging_alert_rule_id.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, addIndexIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v074',
  description: 'messaging_logs.alert_rule_id',
  scriptPath: 'scripts/migrations/v074_messaging_alert_rule_id.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'messaging_logs',
      'alert_rule_id',
      'INT UNSIGNED DEFAULT NULL',
      { exec, after: 'messaging_config_id' },
    );
    await addIndexIfMissing(
      conn,
      schema,
      'messaging_logs',
      'idx_mlog_alert_rule',
      '`alert_rule_id`',
      { exec },
    );
  },
});
