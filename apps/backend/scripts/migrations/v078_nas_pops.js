/**
 * Provix — Migration v078
 * schemas provider:
 *   nas_pops (N:N NAS x POP)
 *   Backfill a partir de nas.pop_id (coluna legado permanece como POP principal).
 *
 * USO:
 *   node scripts/migrations/v078_nas_pops.js --slug=bflink
 *   node scripts/migrations/v078_nas_pops.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v078';
const SCRIPT_PATH = 'scripts/migrations/v078_nas_pops.js';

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
  console.log(`\nAplicando ${VERSION} em: ${schema}.nas_pops`);

  if (await tableExists(conn, schema, 'nas_pops')) {
    console.log('  SKIP: nas_pops ja existe');
  } else {
    await conn.query(`
    CREATE TABLE \`${schema}\`.\`nas_pops\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`nas_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_nas_pop\` (\`nas_id\`, \`pop_id\`),
      KEY \`idx_np_pop\` (\`pop_id\`),
      CONSTRAINT \`fk_np_nas\` FOREIGN KEY (\`nas_id\`)
        REFERENCES \`${schema}\`.\`nas\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_np_pop\` FOREIGN KEY (\`pop_id\`)
        REFERENCES \`${schema}\`.\`pops\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
    console.log('  OK: CREATE TABLE nas_pops');
  }

  const [inserted] = await conn.query(`
    INSERT IGNORE INTO \`${schema}\`.\`nas_pops\` (\`nas_id\`, \`pop_id\`)
    SELECT n.id, n.pop_id
    FROM \`${schema}\`.\`nas\` n
    INNER JOIN \`${schema}\`.\`pops\` p ON p.id = n.pop_id
    WHERE n.pop_id IS NOT NULL
  `);
  console.log(`  OK: backfill nas.pop_id -> nas_pops (${inserted.affectedRows || 0} linhas)`);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v078_nas_pops.js --slug=bflink | --all');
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
    [VERSION, 'nas_pops — vinculo N:N NAS x POP', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v078.');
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
