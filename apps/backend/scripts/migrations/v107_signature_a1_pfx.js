/**
 * Provix — Migration v107
 * Guarda o arquivo A1 no banco. O disco do pod nao sobrevive ao restart.
 *
 * USO:
 *   node scripts/migrations/v107_signature_a1_pfx.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v107';
const DESCRIPTION = 'Assinatura eletronica — arquivo A1 no banco';
const SCRIPT_PATH = 'scripts/migrations/v107_signature_a1_pfx.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'company_settings',
        'signature_cert_pfx',
        'MEDIUMBLOB NULL',
        { exec, after: 'signature_cert_password' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
