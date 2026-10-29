/**
 * Provix — Migration v075
 * Acrescenta 'whatsapp' ao fim de messaging_configs.channel.
 *
 * USO:
 *   node scripts/migrations/v075_messaging_whatsapp_channel.js --slug=bflink
 *   node scripts/migrations/v075_messaging_whatsapp_channel.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { enumAddValuesIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v075',
  description: 'messaging_configs.channel — sms e whatsapp',
  scriptPath: 'scripts/migrations/v075_messaging_whatsapp_channel.js',
  async apply({ conn, schema, exec }) {
    const result = await enumAddValuesIfMissing(
      conn,
      schema,
      'messaging_configs',
      'channel',
      ['sms', 'whatsapp'],
      { exec },
    );
    if (result.missingColumn) {
      throw new Error(`messaging_configs.channel ausente em ${schema}; aplique v073 antes`);
    }
  },
});
