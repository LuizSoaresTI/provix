/**
 * Provix — Migration v040
 * noc_support_sessions.noc_user_id CHAR(36) — alinha com provix_core.users.id (UUID)
 *
 * USO:
 *   node scripts/migrations/v040_noc_support_sessions_user_id_char36.js
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v040';
const SCRIPT_PATH = 'scripts/migrations/v040_noc_support_sessions_user_id_char36.js';

async function applyCore(conn) {
  console.log('\nAplicando v040 em: provix_core');

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`noc_support_sessions\`
      MODIFY COLUMN \`noc_user_id\` CHAR(36) NOT NULL
  `);
  console.log('  OK: noc_support_sessions.noc_user_id agora e CHAR(36)');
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
      'noc_support_sessions.noc_user_id CHAR(36) — UUID do super admin',
      SCRIPT_PATH,
    ],
  );

  await applyCore(conn);
  console.log('\nv040 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
