/**
 * Provix — Migration v036
 * Tabelas access_logs e user_sessions por provedor
 *
 * USO:
 *   node scripts/migrations/v036_access_logs.js --slug=bflink
 *   node scripts/migrations/v036_access_logs.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v036';
const SCRIPT_PATH = 'scripts/migrations/v036_access_logs.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v036 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`access_logs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`user_name\` VARCHAR(150) NOT NULL,
      \`action\` ENUM('login_ok', 'login_failed', 'logout') NOT NULL,
      \`ip\` VARCHAR(45) NULL,
      \`device\` VARCHAR(50) NULL COMMENT 'Desktop ou Mobile',
      \`os\` VARCHAR(80) NULL,
      \`browser\` VARCHAR(80) NULL,
      \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_user_id\` (\`user_id\`),
      KEY \`idx_action\` (\`action\`),
      KEY \`idx_created_at\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: access_logs');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`user_sessions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`logged_in_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`logged_out_at\` DATETIME NULL,
      \`ip\` VARCHAR(45) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_user_active\` (\`user_id\`, \`logged_out_at\`),
      KEY \`idx_user_id\` (\`user_id\`),
      KEY \`idx_logged_out_at\` (\`logged_out_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: user_sessions');

  console.log(`\n  v036 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'Logs de acesso e sessoes ativas de usuarios — access_logs, user_sessions',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `,
      [VERSION],
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v036_access_logs.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v036.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyToSchema(conn, slug);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `,
        [slug, VERSION],
      );
      console.log(`OK: ${slug}`);
    } catch (err) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      console.error(`ERRO: ${slug} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigration v036 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
