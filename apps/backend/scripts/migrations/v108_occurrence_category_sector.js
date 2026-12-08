/**
 * Provix — Migration v108
 * Ocorrencia: tipo, setor e usuario responsavel.
 *
 * USO:
 *   node scripts/migrations/v108_occurrence_category_sector.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v108';
const DESCRIPTION = 'Ocorrencia — tipo, setor e usuario responsavel';
const SCRIPT_PATH = 'scripts/migrations/v108_occurrence_category_sector.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'occurrences',
        'occurrence_category',
        "VARCHAR(40) NULL COMMENT 'financeiro, sem_acesso, acesso_lento, alteracao_wifi, retirada_equipamento'",
        { exec, after: 'type', algorithm: 'INSTANT' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'occurrences',
        'sector',
        "VARCHAR(40) NULL COMMENT 'atendimento, financeiro, suporte'",
        { exec, after: 'occurrence_category', algorithm: 'INSTANT' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'occurrences',
        'responsible_user_id',
        'INT UNSIGNED NULL',
        { exec, after: 'sector', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
