/**
 * Provix — Migration v094
 * Gemport e profile TR-069 por OLT.
 * NULL mantem a regra atual: gemport do template (ou 1) e sem comando TR-069.
 *
 * USO:
 *   node scripts/migrations/v094_olt_pppoe_wan_tr069.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v094';
const DESCRIPTION = 'OLT — gemport do service-port e profile TR-069';
const SCRIPT_PATH = 'scripts/migrations/v094_olt_pppoe_wan_tr069.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'default_gemport',
        "SMALLINT(5) UNSIGNED NULL DEFAULT NULL COMMENT 'Gemport do service-port. NULL = regra atual'",
        { exec, after: 'default_srvprofile', algorithm: 'INSTANT' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'tr069_profile_id',
        "SMALLINT(5) UNSIGNED NULL DEFAULT NULL COMMENT 'ont tr069-server-config profile-id. NULL = nao envia'",
        { exec, after: 'default_gemport', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
