/**
 * Provix — Migration v067
 * Soft delete de contas portadoras: gateway_configs.deleted_at
 *
 * USO:
 *   node scripts/migrations/v067_gateway_accounts_deleted_at.js --slug=bflink
 *   node scripts/migrations/v067_gateway_accounts_deleted_at.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v067';
const SCRIPT_PATH = 'scripts/migrations/v067_gateway_accounts_deleted_at.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v067 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }

  if (await columnExists(conn, schema, 'gateway_configs', 'deleted_at')) {
    console.log('  SKIP: gateway_configs.deleted_at ja existe');
  } else {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        ADD COLUMN \`deleted_at\` DATETIME NULL
    `);
    console.log('  OK: gateway_configs.deleted_at');
  }

  console.log(`\n  v067 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();
  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'released')
  `,
    [VERSION, 'Soft delete de contas portadoras (deleted_at)', SCRIPT_PATH],
  );
  await conn.query(
    `
    UPDATE provix_core.schema_migration_versions
    SET status = 'released', tested_at = COALESCE(tested_at, NOW()), released_at = COALESCE(released_at, NOW()),
        released_by = COALESCE(released_by, 'Sistema')
    WHERE version = ?
  `,
    [VERSION],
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
    console.log('Uso: node v067_gateway_accounts_deleted_at.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v067.');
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
  console.log('\nMigration v067 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
