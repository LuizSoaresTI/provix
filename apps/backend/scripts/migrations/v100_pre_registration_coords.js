/**
 * Provix — Migration v100
 * Latitude e longitude do pre-cadastro.
 *
 * USO:
 *   node scripts/migrations/v100_pre_registration_coords.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v100';
const DESCRIPTION = 'Pre-cadastro — latitude e longitude';
const SCRIPT_PATH = 'scripts/migrations/v100_pre_registration_coords.js';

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
        'address_lat',
        'DECIMAL(10,7) NULL',
        { exec, after: 'address_zip', algorithm: 'INSTANT' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'client_pre_registrations',
        'address_lng',
        'DECIMAL(10,7) NULL',
        { exec, after: 'address_lat', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
