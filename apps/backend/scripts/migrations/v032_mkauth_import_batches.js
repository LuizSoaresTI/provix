/**
 * Provix — Migration v032
 * Tabelas de lote MK-Auth. CREATE IF NOT EXISTS, sem DROP.
 *
 * USO:
 *   node scripts/migrations/v032_mkauth_import_batches.js --slug=bflink
 *   node scripts/migrations/v032_mkauth_import_batches.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing } = require('./lib/ddl-helpers');

function batchesSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`mkauth_import_batches\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`batch_uuid\` VARCHAR(36) NOT NULL,
      \`maz_import_id\` VARCHAR(36) NULL,
      \`slug\` VARCHAR(100) NOT NULL,
      \`committed_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`inserted_counts\` JSON NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_mkauth_batch_uuid\` (\`batch_uuid\`),
      KEY \`idx_mkauth_batches_committed\` (\`committed_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function entitiesSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`mkauth_import_entities\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`batch_id\` INT UNSIGNED NOT NULL,
      \`entity_type\` ENUM('pop','nas','service_plan','client','contract','invoice') NOT NULL,
      \`entity_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_mkauth_entity\` (\`batch_id\`, \`entity_type\`, \`entity_id\`),
      KEY \`idx_mkauth_entities_batch\` (\`batch_id\`),
      KEY \`idx_mkauth_entities_lookup\` (\`entity_type\`, \`entity_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

runIspMigration({
  version: 'v032',
  description: 'MK-Auth — tabelas de lote de importacao por provedor',
  scriptPath: 'scripts/migrations/v032_mkauth_import_batches.js',
  async apply({ conn, schema, exec }) {
    await createTableIfMissing(conn, schema, 'mkauth_import_batches', batchesSql(schema), { exec });
    await createTableIfMissing(conn, schema, 'mkauth_import_entities', entitiesSql(schema), { exec });
  },
});
