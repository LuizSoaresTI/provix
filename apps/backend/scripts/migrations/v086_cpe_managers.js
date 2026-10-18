/**
 * Provix — Migration v086
 * Cadastro da integracao GenieACS (TR-069).
 *
 * USO:
 *   node scripts/migrations/v086_cpe_managers.js --slug=bflink
 *   node scripts/migrations/v086_cpe_managers.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v086';
const SCRIPT_PATH = 'scripts/migrations/v086_cpe_managers.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}`);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`cpe_managers\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`vendor\` VARCHAR(32) NOT NULL DEFAULT 'genieacs',
      \`description\` VARCHAR(200) NOT NULL,
      \`url\` VARCHAR(500) NOT NULL,
      \`token_encrypted\` TEXT NULL,
      \`username_paths\` JSON NOT NULL,
      \`debug\` TINYINT(1) NOT NULL DEFAULT 0,
      \`show_wifi_password\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_enabled\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_wifi\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_dns\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_ping\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_speedtest\` TINYINT(1) NOT NULL DEFAULT 0,
      \`filter_by_pop\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_cpe_managers_active\` (\`is_active\`, \`deleted_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`cpe_manager_pops\` (
      \`cpe_manager_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`cpe_manager_id\`, \`pop_id\`),
      KEY \`idx_cpe_manager_pops_pop\` (\`pop_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: cpe_managers, cpe_manager_pops');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v086_cpe_managers.js --slug=bflink | --all');
    process.exit(1);
  }

  const conn = await getConnection();
  await ensureControlTables(conn);
  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'Integracao GenieACS TR-069 — cadastro', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v086.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await apply(conn, slug);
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
      console.error(`ERRO ${slug}: ${err.message}`);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
