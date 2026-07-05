/**
 * Provix — Migration v038
 * providers.saas_plan_id nullable (provix_core) — cadastro sem plano SaaS legado obrigatorio
 *
 * USO:
 *   node scripts/migrations/v038_providers_saas_plan_id_nullable.js
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v038';
const SCRIPT_PATH = 'scripts/migrations/v038_providers_saas_plan_id_nullable.js';

async function applyCore(conn) {
  console.log('\nAplicando v038 em: provix_core');

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`providers\`
      MODIFY COLUMN \`saas_plan_id\` CHAR(36) NULL
  `);
  console.log('  OK: providers.saas_plan_id agora aceita NULL');
}

async function run() {
  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'providers.saas_plan_id nullable — cadastro de provedor sem plano SaaS legado',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv038 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
