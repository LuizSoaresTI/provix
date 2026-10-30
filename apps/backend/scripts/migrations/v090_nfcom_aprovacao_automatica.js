/**
 * Provix — Migration v090
 * NFCom — aprovacao automatica (gera e transmite a SEFAZ).
 * Desligada por padrao: a nota continua pendente de aprovacao.
 *
 * USO:
 *   node scripts/migrations/v090_nfcom_aprovacao_automatica.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v090';
const DESCRIPTION = 'NFCom — coluna de aprovacao automatica';
const SCRIPT_PATH = 'scripts/migrations/v090_nfcom_aprovacao_automatica.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'provider_settings',
        'nfcom_aprovacao_automatica',
        'TINYINT(1) NOT NULL DEFAULT 0',
        { exec, after: 'nfcom_ativo', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
