/**
 * Provix — Migration v063
 * schemas provider:
 *   service_plan_pops (N:N plano x POP)
 *   Plano sem linhas = disponivel em todos os POPs.
 *
 * USO:
 *   node scripts/migrations/v063_service_plan_pops.js --slug=bflink
 *   node scripts/migrations/v063_service_plan_pops.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v063';
const SCRIPT_PATH = 'scripts/migrations/v063_service_plan_pops.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
    LIMIT 1
  `,
    [schema, table],
  );
  return rows.length > 0;
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.service_plan_pops`);

  if (await tableExists(conn, schema, 'service_plan_pops')) {
    console.log('  SKIP: service_plan_pops ja existe');
    return;
  }

  await conn.query(`
    CREATE TABLE \`${schema}\`.\`service_plan_pops\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`service_plan_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_plan_pop\` (\`service_plan_id\`, \`pop_id\`),
      KEY \`idx_spp_pop\` (\`pop_id\`),
      CONSTRAINT \`fk_spp_plan\` FOREIGN KEY (\`service_plan_id\`)
        REFERENCES \`${schema}\`.\`service_plans\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_spp_pop\` FOREIGN KEY (\`pop_id\`)
        REFERENCES \`${schema}\`.\`pops\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE TABLE service_plan_pops');
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v063_service_plan_pops.js --slug=bflink | --all',
    );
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
    [
      VERSION,
      'service_plan_pops — disponibilidade de plano por POP (N:N)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v063.');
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
