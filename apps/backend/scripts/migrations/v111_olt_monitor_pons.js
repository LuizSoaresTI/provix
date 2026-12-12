/**
 * Provix — Migration v111
 * Placas e PONs do monitoramento: estado da placa e potencia de saida do GBIC.
 *
 * USO:
 *   node scripts/migrations/v111_olt_monitor_pons.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');

const VERSION = 'v111';
const DESCRIPTION = 'Monitoramento de placa e do sinal de saida do GBIC da PON';
const SCRIPT_PATH = 'scripts/migrations/v111_olt_monitor_pons.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ schema, exec }) {
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_monitor_boards\` (
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`frame_id\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`slot\` INT UNSIGNED NOT NULL,
          \`board_name\` VARCHAR(40) NOT NULL DEFAULT '',
          \`work_mode\` VARCHAR(16) NOT NULL DEFAULT 'servico',
          \`oper_status\` VARCHAR(16) NOT NULL DEFAULT 'other',
          \`last_polled_at\` DATETIME NULL,
          PRIMARY KEY (\`olt_id\`, \`frame_id\`, \`slot\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_monitor_pons\` (
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`slot\` INT UNSIGNED NOT NULL,
          \`port\` INT UNSIGNED NOT NULL,
          \`link_status\` VARCHAR(16) NOT NULL DEFAULT 'unknown',
          \`oper_status\` VARCHAR(16) NOT NULL DEFAULT 'unknown',
          \`tx_dbm\` DECIMAL(6,2) NULL,
          \`last_polled_at\` DATETIME NULL,
          PRIMARY KEY (\`olt_id\`, \`slot\`, \`port\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
