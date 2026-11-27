/**
 * Provix — Migration v098
 * RG do cliente. O formulario ja enviava o campo, mas a coluna nao existia
 * e o INSERT descartava o valor. A ficha lia clients.rg e mostrava traco.
 *
 * USO:
 *   node scripts/migrations/v098_clients_rg.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v098';
const DESCRIPTION = 'Cliente — coluna rg';
const SCRIPT_PATH = 'scripts/migrations/v098_clients_rg.js';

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
        'rg',
        'VARCHAR(30) NULL',
        { exec, after: 'cpf_cnpj', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
