/**
 * Provix — Migration v103
 * Segunda foto da assinatura (documento) e dados do aparelho de quem assinou.
 *
 * USO:
 *   node scripts/migrations/v103_contract_signature_photos.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v103';
const DESCRIPTION = 'Assinatura eletronica — foto do documento, IP e aparelho';
const SCRIPT_PATH = 'scripts/migrations/v103_contract_signature_photos.js';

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
        'document_photo_key',
        'VARCHAR(255) NULL',
        { exec, after: 'photo_bytes' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'document_photo_sha256',
        'CHAR(64) NULL',
        { exec, after: 'document_photo_key' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'document_photo_mime',
        'VARCHAR(40) NULL',
        { exec, after: 'document_photo_sha256' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'document_photo_bytes',
        'INT UNSIGNED NULL',
        { exec, after: 'document_photo_mime' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signer_ip',
        'VARCHAR(80) NULL',
        { exec, after: 'document_photo_bytes' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'contract_signatures',
        'signer_user_agent',
        'VARCHAR(400) NULL',
        { exec, after: 'signer_ip' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
