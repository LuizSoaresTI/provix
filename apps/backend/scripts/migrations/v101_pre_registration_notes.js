/**
 * Provix — Migration v101
 * Observacao livre do pre-cadastro.
 *
 * USO:
 *   node scripts/migrations/v101_pre_registration_notes.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v101';
const DESCRIPTION = 'Pre-cadastro — observacao livre';
const SCRIPT_PATH = 'scripts/migrations/v101_pre_registration_notes.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'client_pre_registrations',
        'notes',
        'TEXT NULL',
        { exec, after: 'address_lng' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
