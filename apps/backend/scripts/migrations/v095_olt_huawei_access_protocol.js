/**
 * Provix — Migration v095
 * OLT Huawei escolhe SSH ou Telnet no cadastro.
 * Padrao ssh: OLTs ja existentes continuam no cliente SSH.
 * Parks, ZTE e 2Flex ignoram a coluna e seguem pelo olt-service.
 *
 * USO:
 *   node scripts/migrations/v095_olt_huawei_access_protocol.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v095';
const DESCRIPTION = 'OLT Huawei — access_protocol ssh ou telnet';
const SCRIPT_PATH = 'scripts/migrations/v095_olt_huawei_access_protocol.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'access_protocol',
        "ENUM('ssh','telnet') NOT NULL DEFAULT 'ssh' COMMENT 'Acesso da OLT Huawei. Parks, ZTE e 2Flex ignoram'",
        { exec, after: 'ssh_port', algorithm: 'INSTANT' },
      );
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
