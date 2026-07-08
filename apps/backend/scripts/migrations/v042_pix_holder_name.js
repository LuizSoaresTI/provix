/**
 * Provix — Migration v042
 * gateway_configs.pix_holder_name — nome do titular da chave Pix (EMV campo 59)
 *
 * USO:
 *   node scripts/migrations/v042_pix_holder_name.js --slug=bflink
 *   node scripts/migrations/v042_pix_holder_name.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v042';
const SCRIPT_PATH = 'scripts/migrations/v042_pix_holder_name.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v042 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }

  if (!(await columnExists(conn, schema, 'gateway_configs', 'pix_holder_name'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        ADD COLUMN \`pix_holder_name\` VARCHAR(100) NULL
        COMMENT 'Nome do titular da chave Pix (payload EMV campo 59)'
        AFTER \`pix_key\`
    `);
    console.log('  OK: gateway_configs.pix_holder_name');
  } else {
    console.log('  SKIP: gateway_configs.pix_holder_name ja existe');
  }

  const [backfill] = await conn.query(`
    UPDATE \`${schema}\`.\`gateway_configs\`
    SET \`pix_holder_name\` = \`apelido\`
    WHERE \`gateway\` = 'internal'
      AND (\`pix_holder_name\` IS NULL OR TRIM(\`pix_holder_name\`) = '')
      AND \`apelido\` IS NOT NULL
      AND TRIM(\`apelido\`) != ''
  `);
  console.log(
    `  OK: backfill pix_holder_name = apelido (${backfill.affectedRows ?? 0} conta(s) internal)`,
  );

  console.log(`\n  v042 aplicada com sucesso em: ${schema}`);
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
      'gateway_configs.pix_holder_name — titular da chave Pix para EMV + backfill apelido',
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
    console.log('Uso: node v042_pix_holder_name.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v042.');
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
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log('\nMigration v042 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
