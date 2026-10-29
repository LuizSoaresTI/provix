/**
 * Provix — Migration v047
 * Acrescenta '2flex' ao fim de olts.vendor, preservando os valores atuais.
 *
 * USO:
 *   node scripts/migrations/v047_olt_2flex_support.js --slug=bflink
 *   node scripts/migrations/v047_olt_2flex_support.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, enumAddValuesIfMissing } = require('./lib/ddl-helpers');

const REQUIRED = ['huawei', 'parks', 'zte', '2flex'];

runIspMigration({
  version: 'v047',
  description: "OLT 2Flex — vendor '2flex' em olts.vendor",
  scriptPath: 'scripts/migrations/v047_olt_2flex_support.js',
  async apply({ conn, schema, exec }) {
    const added = await addColumnIfMissing(
      conn,
      schema,
      'olts',
      'vendor',
      "ENUM('huawei','parks','zte','2flex') NOT NULL DEFAULT 'huawei'",
      { exec, after: 'model' },
    );
    if (!added) {
      await enumAddValuesIfMissing(conn, schema, 'olts', 'vendor', REQUIRED, { exec });
    }
  },
});
