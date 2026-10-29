/**
 * Modelo obrigatorio a partir da v089.
 *
 * Copie este arquivo para v089_descricao.js, troque VERSION, DESCRIPTION
 * e o bloco apply. Acrescente a versao em manifest/objetos-esperados.json
 * (sem example:true) com os objetos que o verificador deve enxergar.
 *
 * Regras:
 *   - --slug ou --all; --dry-run so imprime o SQL
 *   - se os objetos do manifesto ja existem, nao repete o DDL; registra
 *     success somente quando a linha ainda nao existe
 *   - erro em um slug grava status=error e segue para o proximo
 *   - success so depois que o manifesto da versao confere no schema
 *   - sem DROP
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'vNNN';
const DESCRIPTION = 'descreva o objeto novo';
const SCRIPT_PATH = 'scripts/migrations/TEMPLATE-vNNN.js';

if (require.main === module) {
  if (VERSION === 'vNNN') {
    console.log('TEMPLATE nao executa. Copie para v089_descricao.js e registre no manifesto.');
    process.exit(0);
  }
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'exemplo',
        'exemplo_col',
        'VARCHAR(50) NULL',
        { exec },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
