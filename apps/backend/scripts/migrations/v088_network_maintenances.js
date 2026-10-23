/**
 * Provix — Migration v088
 * Cadastro de manutencao e falha de rede.
 *
 * USO:
 *   node scripts/migrations/v088_network_maintenances.js --slug=bflink
 *   node scripts/migrations/v088_network_maintenances.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v088';
const SCRIPT_PATH = 'scripts/migrations/v088_network_maintenances.js';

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
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenances\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`description\` VARCHAR(200) NOT NULL,
      \`starts_at\` DATETIME NOT NULL,
      \`ends_at\` DATETIME NOT NULL,
      \`notes\` TEXT NULL,
      \`central_message\` TEXT NULL,
      \`ura_message\` TEXT NULL,
      \`send_sms\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`severity\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`status\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_network_maintenances_window\` (\`is_active\`, \`deleted_at\`, \`starts_at\`, \`ends_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_pops\` (
      \`maintenance_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`maintenance_id\`, \`pop_id\`),
      KEY \`idx_network_maintenance_pops_pop\` (\`pop_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_nas\` (
      \`maintenance_id\` INT UNSIGNED NOT NULL,
      \`nas_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`maintenance_id\`, \`nas_id\`),
      KEY \`idx_network_maintenance_nas_nas\` (\`nas_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_maintenance_olts\` (
      \`maintenance_id\` INT UNSIGNED NOT NULL,
      \`olt_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`maintenance_id\`, \`olt_id\`),
      KEY \`idx_network_maintenance_olts_olt\` (\`olt_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: network_maintenances e vinculos de POP, NAS e OLT');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v088_network_maintenances.js --slug=bflink | --all');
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
    [VERSION, 'Manutencao e falha de rede', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v088.');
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
