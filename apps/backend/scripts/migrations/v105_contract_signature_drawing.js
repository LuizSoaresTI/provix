/**
 * Provix — Migration v105
 * Assinatura desenhada pelo cliente no link do contrato.
 *
 * USO:
 *   node scripts/migrations/v105_contract_signature_drawing.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v105';
const DESCRIPTION = 'Assinatura eletronica — traco do cliente';
const SCRIPT_PATH = 'scripts/migrations/v105_contract_signature_drawing.js';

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
        'signature_image_key',
        'VARCHAR(255) NULL',
        { exec, after: 'signer_accuracy_m' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signature_image_sha256',
        'CHAR(64) NULL',
        { exec, after: 'signature_image_key' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signature_image_mime',
        'VARCHAR(40) NULL',
        { exec, after: 'signature_image_sha256' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signature_image_bytes',
        'INT UNSIGNED NULL',
        { exec, after: 'signature_image_mime' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
