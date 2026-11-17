/**
 * Provix — Migration v096
 * Perfil WAN da OLT Huawei (ont wan-config profile-id).
 * NULL: a liberacao cria a interface com ont internet-config e nao envia wan-config.
 *
 * USO:
 *   node scripts/migrations/v096_olt_wan_profile_id.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v096';
const DESCRIPTION = 'OLT Huawei — wan_profile_id da interface WAN';
const SCRIPT_PATH = 'scripts/migrations/v096_olt_wan_profile_id.js';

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
        'wan_profile_id',
        "INT UNSIGNED NULL COMMENT 'ont wan-config profile-id. NULL nao envia o comando'",
        { exec, after: 'tr069_profile_id', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
