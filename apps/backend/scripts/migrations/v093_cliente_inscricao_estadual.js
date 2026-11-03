/**
 * Provix — Migration v093
 * Inscrição Estadual do cliente (destinatário da NFCom).
 *
 * USO:
 *   node scripts/migrations/v093_cliente_inscricao_estadual.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v093';
const DESCRIPTION = 'Cliente — inscricao estadual para NFCom de CNPJ';
const SCRIPT_PATH = 'scripts/migrations/v093_cliente_inscricao_estadual.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'clients',
        'inscricao_estadual',
        'VARCHAR(20) NULL',
        { exec, after: 'ie_indicador', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
