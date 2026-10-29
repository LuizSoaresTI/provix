/**
 * Provix — Migration v042
 * gateway_configs.pix_holder_name
 *
 * USO:
 *   node scripts/migrations/v042_pix_holder_name.js --slug=bflink
 *   node scripts/migrations/v042_pix_holder_name.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v042',
  description: 'gateway_configs.pix_holder_name — titular da chave Pix',
  scriptPath: 'scripts/migrations/v042_pix_holder_name.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'gateway_configs',
      'pix_holder_name',
      "VARCHAR(100) NULL COMMENT 'Nome do titular da chave Pix (payload EMV campo 59)'",
      { exec, after: 'pix_key' },
    );
    await exec(
      `UPDATE \`${schema}\`.\`gateway_configs\` SET \`pix_holder_name\` = \`apelido\` ` +
        `WHERE \`gateway\` = 'internal' AND (\`pix_holder_name\` IS NULL OR TRIM(\`pix_holder_name\`) = '') ` +
        `AND \`apelido\` IS NOT NULL AND TRIM(\`apelido\`) != ''`,
    );
  },
});
