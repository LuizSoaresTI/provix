/**
 * Provix — Migration v109
 * Manutencao restrita por cidade, bairro e rua.
 *
 * USO:
 *   node scripts/migrations/v109_network_maintenance_address.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');

const VERSION = 'v109';
const DESCRIPTION = 'Manutencao — cidade, bairro e rua';
const SCRIPT_PATH = 'scripts/migrations/v109_network_maintenance_address.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ schema, exec }) {
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_cities\` (
          \`maintenance_id\` INT UNSIGNED NOT NULL,
          \`city\` VARCHAR(100) NOT NULL,
          PRIMARY KEY (\`maintenance_id\`, \`city\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_neighborhoods\` (
          \`maintenance_id\` INT UNSIGNED NOT NULL,
          \`neighborhood\` VARCHAR(100) NOT NULL,
          PRIMARY KEY (\`maintenance_id\`, \`neighborhood\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_streets\` (
          \`maintenance_id\` INT UNSIGNED NOT NULL,
          \`street\` VARCHAR(200) NOT NULL,
          PRIMARY KEY (\`maintenance_id\`, \`street\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
