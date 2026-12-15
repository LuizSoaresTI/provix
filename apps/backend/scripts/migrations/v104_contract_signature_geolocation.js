/**
 * Provix — Migration v104
 * Geolocalizacao do aparelho no envio da assinatura eletronica.
 *
 * USO:
 *   node scripts/migrations/v104_contract_signature_geolocation.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v104';
const DESCRIPTION = 'Assinatura eletronica — geolocalizacao do aparelho';
const SCRIPT_PATH = 'scripts/migrations/v104_contract_signature_geolocation.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signer_latitude',
        'DECIMAL(10,7) NULL',
        { exec, after: 'signer_user_agent' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signer_longitude',
        'DECIMAL(10,7) NULL',
        { exec, after: 'signer_latitude' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signer_accuracy_m',
        'INT UNSIGNED NULL',
        { exec, after: 'signer_longitude' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
